import { test } from '@japa/runner'
import database from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { TransactionManager } from '@kevinjohn/adonisjs-account-kit/transaction'
import accessControl from '#config/access_control'
import Team from '#models/team'
import User from '#models/user'
import { masqueradeOperatorEmails } from '#config/operators'
import { setupAccountDatabase } from '#tests/helpers/account_database'
import { FormSession } from '#tests/helpers/form_session'

const password = 'CombinedPass123!'
const outOfDate =
  'This page was out of date, so your change was not saved. Review the page and try again.'
const modeChanged =
  'This page was out of date because masquerade started or ended, so your change was not saved. Reopen the page to try again.'

test.group('masquerade with access control', (group) => {
  /** A team with an owner, a viewer and an editor, and an operator who belongs to none of it. */
  async function createTeam() {
    masqueradeOperatorEmails.add('operator@example.test')
    const operator = await User.create({ email: 'operator@example.test', password })
    const owner = await User.create({ email: 'owner@example.test', password })
    const viewer = await User.create({ email: 'viewer@example.test', password })
    const editor = await User.create({ email: 'editor@example.test', password })
    const team = await new TransactionManager(database).run(async (trx) => {
      const created = await Team.create({ name: 'Rockets' }, { client: trx })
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
    return { operator, viewer, editor, team }
  }

  /** Starts an editable masquerade as `target` from the operator page. */
  async function actAs(session: FormSession, target: User) {
    await session.request('/masquerade/accounts')
    const started = await session.request('/masquerade/start', {
      _masqueradeContext: session.field('_masqueradeContext') ?? '',
      targetId: String(target.id),
      access: 'edit',
    })
    if (started.headers.get('location') !== '/dashboard')
      throw new Error('Masquerade did not start')
    await session.request('/dashboard')
  }

  /** Ends the masquerade from the operator page. */
  async function stop(session: FormSession) {
    await session.request('/masquerade/accounts')
    await session.request('/masquerade/stop', {
      _masqueradeContext: session.field('_masqueradeContext') ?? '',
    })
  }

  /** Submits the rename form, asking for JSON:API so a refusal carries its code. */
  async function rename(session: FormSession, teamId: number, name: string) {
    await session.request(`/teams/${teamId}`)
    // The page's own forms carry the context token it was rendered with.
    const context = session.field('_masqueradeContext') ?? ''
    return session.request(
      `/teams/${teamId}`,
      { name, _masqueradeContext: context },
      'application/vnd.api+json'
    )
  }

  async function teamName(teamId: number) {
    const team = await Team.findOrFail(teamId)
    return team.name
  }

  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    return async () => {
      masqueradeOperatorEmails.clear()
      await cleanup()
    }
  })

  test('the team sees the masqueraded account, not the operator', async ({ assert }) => {
    const { operator, viewer, editor, team } = await createTeam()
    const session = new FormSession()
    await session.login(operator.email, password)

    await actAs(session, viewer)
    assert.include(session.html, 'Signed in as <strong>viewer@example.test</strong>')
    const refused = await rename(session, team.id, 'Viewer was here')
    assert.equal(refused.status, 403)
    const refusal = (await refused.json()) as { errors: Array<{ code: string }> }
    assert.equal(refusal.errors[0].code, 'E_AUTHORIZATION_FAILURE')
    assert.equal(await teamName(team.id), 'Rockets')
    await stop(session)

    await actAs(session, editor)
    assert.include(session.html, 'Signed in as <strong>editor@example.test</strong>')
    const renamed = await rename(session, team.id, 'Comets')
    assert.equal(renamed.headers.get('location'), `/teams/${team.id}`)
    assert.equal(await teamName(team.id), 'Comets')
    await stop(session)

    await session.request('/dashboard')
    assert.include(session.html, 'Signed in as <strong>operator@example.test</strong>')
    const outside = await session.request(`/teams/${team.id}`, undefined, 'application/json')
    assert.equal(outside.status, 403)
    const forbidden = (await outside.json()) as { errors: Array<{ code: string }> }
    assert.equal(forbidden.errors[0].code, 'E_ACCESS_CONTROL_FORBIDDEN')
  })

  test('a write without the page context token, or from before a mode change, is refused', async ({
    assert,
    db,
  }) => {
    const { operator, editor, team } = await createTeam()
    const session = new FormSession()
    await session.login(operator.email, password)
    await actAs(session, editor)

    await session.request(`/teams/${team.id}`)
    const missing = await session.request(`/teams/${team.id}`, { name: 'No context' })
    assert.equal(missing.status, 302)
    await session.request(missing.headers.get('location')!)
    assert.include(session.html, outOfDate)
    await db.assertHas('teams', { id: team.id, name: 'Rockets' })

    // A JSON caller keeps the package's own answer.
    const json = await session.request(
      `/teams/${team.id}`,
      { name: 'No context' },
      'application/json'
    )
    assert.equal(json.status, 428)
    const required = (await json.json()) as { errors: Array<{ code: string }> }
    assert.equal(required.errors[0].code, 'E_MASQUERADE_CONTEXT_REQUIRED')
    // So does a caller that names no type, such as a script sending `*/*`.
    const anyType = await session.request(`/teams/${team.id}`, { name: 'No context' }, '*/*')
    assert.equal(anyType.status, 428)

    // The rename form was rendered during the masquerade, which then ends in another tab.
    await session.request(`/teams/${team.id}`)
    const rendered = session.field('_masqueradeContext')!
    await stop(session)
    const stale = await session.request(`/teams/${team.id}`, {
      name: 'Stale',
      _masqueradeContext: rendered,
    })
    // The operator is not on this team, so going back would answer 403; the dashboard opens.
    assert.equal(stale.headers.get('location'), '/dashboard')
    await session.request('/dashboard')
    assert.include(session.html, modeChanged)
    await db.assertHas('teams', { id: team.id, name: 'Rockets' })
  })
})
