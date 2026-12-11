import { test } from '@japa/runner'
import database from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { TransactionManager } from '@kevinjohn/adonisjs-account-kit/transaction'
import accessControl from '#config/access_control'
import { TeamFactory } from '#database/factories/team_factory'
import { UserFactory } from '#database/factories/user_factory'
import type User from '#models/user'
import { masqueradeOperatorEmails } from '#config/operators'
import { setupAccountDatabase } from '#tests/helpers/account_database'
import { InertiaSession } from '#tests/helpers/inertia_session'

const password = 'CombinedPass123!'

type AccountsProps = { mode: { contextToken: string } }
type AppProps = { user?: { email: string } }
type TeamProps = { canWrite: boolean; canInvite: boolean; masquerade: { contextToken: string } }

const outOfDate =
  'This page was out of date, so your change was not saved. Review the page and try again.'
const modeChanged =
  'This page was out of date because masquerade started or ended, so your change was not saved. Reopen the page to try again.'

test.group('masquerade with access control', (group) => {
  /** A team with an owner, a viewer and an editor, and an operator who belongs to none of it. */
  async function createTeam() {
    masqueradeOperatorEmails.add('operator@example.test')
    const operator = await UserFactory.merge({ email: 'operator@example.test', password }).create()
    const owner = await UserFactory.merge({ email: 'owner@example.test', password }).create()
    const viewer = await UserFactory.merge({ email: 'viewer@example.test', password }).create()
    const editor = await UserFactory.merge({ email: 'editor@example.test', password }).create()
    const team = await new TransactionManager(database).run(async (trx) => {
      const created = await TeamFactory.client(trx).merge({ name: 'Rockets' }).create()
      await accessControl.memberships.createFirstMember({
        scopeId: created.id,
        userId: owner.id,
        trx,
      })
      for (const [user, role] of [
        [viewer, 'viewer'],
        [editor, 'editor'],
      ] as const) {
        await accessControl.memberships.grant({ scopeId: created.id, userId: user.id, role, trx })
      }
      return created
    })
    return { operator, owner, viewer, editor, team }
  }

  /** Starts an editable masquerade as `target` and returns the effective account's email. */
  async function actAs(session: InertiaSession, target: User, access = 'edit') {
    const page = await session.readProps<AccountsProps>('/masquerade/accounts')
    const started = await session.request('/masquerade/start', {
      _masqueradeContext: page.mode.contextToken,
      targetId: String(target.id),
      access,
    })
    if (started.headers.get('location') !== '/dashboard')
      throw new Error('Masquerade did not start')
    const dashboard = await session.readProps<AppProps>('/dashboard')
    return dashboard.user?.email
  }

  /** Ends the masquerade from the operator page. */
  async function stop(session: InertiaSession) {
    const page = await session.readProps<AccountsProps>('/masquerade/accounts')
    await session.request('/masquerade/stop', { _masqueradeContext: page.mode.contextToken })
  }

  group.each.setup(async () => {
    const originalOperators = [...masqueradeOperatorEmails]
    masqueradeOperatorEmails.clear()
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    return async () => {
      masqueradeOperatorEmails.clear()
      for (const email of originalOperators) masqueradeOperatorEmails.add(email)
      await cleanup()
    }
  })

  test('the team sees the masqueraded account, not the operator', async ({ assert, db }) => {
    const { operator, owner, viewer, editor, team } = await createTeam()
    const session = new InertiaSession()
    await session.login(operator.email, password)

    assert.equal(await actAs(session, viewer), 'viewer@example.test')
    const deletedUsersPage = await session.request('/admin/deleted-users')
    const deletedUsersRestore = await session.request('/admin/deleted-users/1/restore', {})
    assert.equal(deletedUsersPage.status, 403)
    assert.equal(deletedUsersRestore.status, 403)
    for (const blocked of [deletedUsersPage, deletedUsersRestore]) {
      assert.deepInclude(await blocked.json(), {
        errors: [
          {
            code: 'E_MASQUERADE_ACTION_BLOCKED',
            message: 'Action is blocked while masquerading',
            blockedBy: 'sensitive',
          },
        ],
      })
    }
    const viewerPage = await session.readProps<TeamProps>(`/teams/${team.id}`)
    // Bouncer's E_AUTHORIZATION_FAILURE answers an Inertia form with a redirect and an error flash;
    // Inertia turns the redirect after a PUT into 303, so the browser follows it with GET.
    const refused = await session.request(
      `/teams/${team.id}`,
      { name: 'Viewer was here', _masqueradeContext: viewerPage.masquerade.contextToken },
      'PUT'
    )
    assert.equal(refused.status, 303)
    const after = await session.request(`/teams/${team.id}`)
    const page = (await after.json()) as { flash: { error?: string } }
    assert.equal(page.flash.error, 'Access denied')
    await db.assertHas('teams', { id: team.id, name: 'Rockets' })
    await stop(session)

    assert.equal(await actAs(session, editor), 'editor@example.test')
    const renamePage = await session.readProps<TeamProps>(`/teams/${team.id}`)
    const renamed = await session.request(
      `/teams/${team.id}`,
      { name: 'Comets', _masqueradeContext: renamePage.masquerade.contextToken },
      'PUT'
    )
    assert.equal(renamed.headers.get('location'), `/teams/${team.id}`)
    await db.assertHas('teams', { id: team.id, name: 'Comets' })

    const editorPage = await session.readProps<TeamProps>(`/teams/${team.id}`)
    assert.deepEqual(
      { canWrite: editorPage.canWrite, canInvite: editorPage.canInvite },
      { canWrite: true, canInvite: false }
    )
    await stop(session)

    assert.equal(await actAs(session, owner, 'view'), 'owner@example.test')
    const viewOnly = await session.readProps<TeamProps>(`/teams/${team.id}`)
    assert.deepEqual(
      { canWrite: viewOnly.canWrite, canInvite: viewOnly.canInvite },
      { canWrite: false, canInvite: false }
    )
    const refusedViewOnlyUpdate = await session.request(
      `/teams/${team.id}`,
      { name: 'Viewer was here', _masqueradeContext: viewOnly.masquerade.contextToken },
      'PUT'
    )
    assert.equal(refusedViewOnlyUpdate.status, 403)
    await db.assertHas('teams', { id: team.id, name: 'Comets' })
    await stop(session)

    const restored = await session.readProps<AppProps>('/dashboard')
    assert.equal(restored.user?.email, 'operator@example.test')
    const outside = await session.request(`/teams/${team.id}`)
    assert.equal(outside.status, 403)
    const forbidden = (await outside.json()) as { errors: Array<{ code: string }> }
    assert.equal(forbidden.errors[0].code, 'E_ACCESS_CONTROL_FORBIDDEN')
  })

  test('a write without the page context token, or from before a mode change, is refused', async ({
    assert,
    db,
  }) => {
    const { operator, editor, team } = await createTeam()
    const session = new InertiaSession()
    await session.login(operator.email, password)
    await actAs(session, editor)

    /** Follows the redirect after a refused write, as Inertia does, and reads that page. */
    async function recoveryPage(refused: Response) {
      assert.equal(refused.status, 303)
      return session.readPage(refused.headers.get('location')!)
    }

    await session.readProps(`/teams/${team.id}`)
    const missing = await session.request(`/teams/${team.id}`, { name: 'No context' }, 'PUT')
    const missingPage = await recoveryPage(missing)
    assert.equal(missingPage.flash?.error, outOfDate)
    assert.notEqual(missingPage.clearHistory, true)
    await db.assertHas('teams', { id: team.id, name: 'Rockets' })

    // A caller that does not name HTML, such as a script sending `*/*`, keeps the package's answer.
    const script = await session.request(`/teams/${team.id}`, { name: 'No context' }, 'PUT', {
      accept: '*/*',
    })
    assert.equal(script.status, 428)
    const required = (await script.json()) as { errors: Array<{ code: string }> }
    assert.equal(required.errors[0].code, 'E_MASQUERADE_CONTEXT_REQUIRED')

    // The rename form was rendered during the masquerade, which then ends in another tab.
    const rendered = await session.readProps<TeamProps>(`/teams/${team.id}`)
    await stop(session)
    const stale = await session.request(
      `/teams/${team.id}`,
      { name: 'Stale', _masqueradeContext: rendered.masquerade.contextToken },
      'PUT'
    )
    // The operator is not on this team, so going back would answer 403; the dashboard opens.
    assert.equal(stale.headers.get('location'), '/dashboard')
    const stalePage = await recoveryPage(stale)
    assert.equal(stalePage.flash?.error, modeChanged)
    // History from the other mode must not be restored.
    assert.isTrue(stalePage.clearHistory)
    await db.assertHas('teams', { id: team.id, name: 'Rockets' })
  })

  test('unconfirmed soft-delete admins are sent back to the dashboard', async ({ assert }) => {
    const admin = await UserFactory.merge({
      email: 'admin@example.test',
      password,
      isSoftDeleteAdmin: true,
      unverifiedEmail: 'admin@example.test',
    }).create()
    const session = new InertiaSession()
    await session.login(admin.email, password)

    const listed = await session.request('/admin/deleted-users')
    assert.equal(listed.headers.get('location'), '/dashboard')
    const restored = await session.request('/admin/deleted-users/1/restore', {})
    assert.equal(restored.headers.get('location'), '/dashboard')
  })
})
