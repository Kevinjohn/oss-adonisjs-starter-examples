import { test } from '@japa/runner'
import limiter from '@adonisjs/limiter/services/main'
import accessControl from '#config/access_control'
import { UserFactory } from '#database/factories/user_factory'
import User from '#models/user'
import { clearMailbox, requireLinkSentTo, listMessagesTo } from '#tests/helpers/mailbox'
import { setupAccountDatabase } from '#tests/helpers/account_database'
import { InertiaSession } from '#tests/helpers/inertia_session'

const password = 'TeamsPass123!'

type TeamProps = {
  role: string
  canWrite: boolean
  canInvite: boolean
  masquerade: { contextToken: string }
}

test.group('teams', (group) => {
  /** The owner creates a team through the page and lands on it. */
  async function createTeam(owner: InertiaSession, name: string) {
    await owner.readProps('/teams')
    const created = await owner.request('/teams', { name })
    return Number(created.headers.get('location')!.split('/').at(-1))
  }

  /** The owner invites an address to a role; the invitee accepts and signs in. */
  async function inviteAndJoin(owner: InertiaSession, teamId: number, email: string, role: string) {
    await owner.readProps(`/teams/${teamId}`)
    await owner.request(`/teams/${teamId}/invitations`, { email, role })
    const path = new URL(await requireLinkSentTo(email)).pathname
    const member = new InertiaSession()
    await member.readProps(path)
    const accepted = await member.request(path, { password, passwordConfirmation: password })
    if (accepted.headers.get('location') !== '/login') throw new Error(`${email} did not join`)
    await member.login(email, password)
    return member
  }

  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    await clearMailbox()
    return async () => {
      await cleanup()
    }
  })

  test('lists the signed-in account’s teams by name with their roles', async ({ assert }) => {
    const account = await UserFactory.merge({ password }).create()
    const session = new InertiaSession()
    await session.login(account.email, password)
    const rockets = await createTeam(session, 'Rockets')
    const comets = await createTeam(session, 'Comets')

    const { teams } = await session.readProps<{
      teams: { id: number; name: string; role: string }[]
    }>('/teams')
    assert.deepEqual(teams, [
      { id: comets, name: 'Comets', role: 'owner' },
      { id: rockets, name: 'Rockets', role: 'owner' },
    ])
  })

  test('a viewer reads the team but cannot rename it; an editor can', async ({ assert, db }) => {
    await UserFactory.merge({ email: 'owner@example.test', password }).create()
    const owner = new InertiaSession()
    await owner.login('owner@example.test', password)
    const teamId = await createTeam(owner, 'Rockets')

    const viewer = await inviteAndJoin(owner, teamId, 'viewer@example.test', 'viewer')
    const editor = await inviteAndJoin(owner, teamId, 'editor@example.test', 'editor')

    const viewed = await viewer.readProps<TeamProps>(`/teams/${teamId}`)
    assert.equal(viewed.role, 'viewer')
    assert.isFalse(viewed.canWrite)

    // Bouncer's E_AUTHORIZATION_FAILURE answers an Inertia form with a redirect and an error flash;
    // Inertia turns the redirect after a PUT into 303, so the browser follows it with GET.
    const refused = await viewer.request(
      `/teams/${teamId}`,
      { name: 'Viewer was here', _masqueradeContext: viewed.masquerade.contextToken },
      'PUT'
    )
    assert.equal(refused.status, 303)
    const after = await viewer.readPage(`/teams/${teamId}`)
    assert.equal(after.flash?.error, 'Access denied')
    await db.assertHas('teams', { id: teamId, name: 'Rockets' })

    const editorPage = await editor.readProps<TeamProps>(`/teams/${teamId}`)
    const renamed = await editor.request(
      `/teams/${teamId}`,
      { name: 'Comets', _masqueradeContext: editorPage.masquerade.contextToken },
      'PUT'
    )
    assert.equal(renamed.status, 303)
    assert.equal(renamed.headers.get('location'), `/teams/${teamId}`)
    await db.assertHas('teams', { id: teamId, name: 'Comets' })

    const viewerUser = await User.findByOrFail('email', 'viewer@example.test')
    const memberships = await accessControl.memberships.listForUser(viewerUser.id)
    assert.deepEqual(
      memberships.map(({ scopeId, role }) => ({ scopeId, role })),
      [{ scopeId: teamId, role: 'viewer' }]
    )
  })

  test('an account outside the team is refused', async ({ assert }) => {
    await UserFactory.merge({ email: 'owner@example.test', password }).create()
    await UserFactory.merge({ email: 'outsider@example.test', password }).create()
    const owner = new InertiaSession()
    await owner.login('owner@example.test', password)
    const teamId = await createTeam(owner, 'Rockets')

    const outsider = new InertiaSession()
    await outsider.login('outsider@example.test', password)
    const refused = await outsider.request(`/teams/${teamId}`)
    assert.equal(refused.status, 403)
    // The scope middleware returns its structured forbidden error at this status.
    const body = (await refused.json()) as { errors: Array<{ code: string }> }
    assert.equal(body.errors[0].code, 'E_ACCESS_CONTROL_FORBIDDEN')
  })

  test('an account with an unconfirmed address cannot create a team', async ({ assert, db }) => {
    await UserFactory.merge({
      email: 'pending@example.test',
      password,
      unverifiedEmail: 'pending@example.test',
    }).create()
    const pending = new InertiaSession()
    await pending.login('pending@example.test', password)
    await pending.readProps('/dashboard')
    const refused = await pending.request('/teams', { name: 'Spam' })
    assert.equal(refused.headers.get('location'), '/dashboard')
    await db.assertCount('teams', 0)
  })

  test('an editor receives an access refusal and no invitation is stored', async ({
    assert,
    db,
  }) => {
    await UserFactory.merge({ email: 'owner@example.test', password }).create()
    const owner = new InertiaSession()
    await owner.login('owner@example.test', password)
    const teamId = await createTeam(owner, 'Rockets')
    const editor = await inviteAndJoin(owner, teamId, 'editor@example.test', 'editor')

    const page = await editor.readProps<TeamProps>(`/teams/${teamId}`)
    assert.isFalse(page.canInvite)
    const refused = await editor.request(`/teams/${teamId}/invitations`, {
      email: 'friend@example.test',
      role: 'viewer',
    })
    assert.equal(refused.status, 302)
    const refusedPage = await editor.readPage(`/teams/${teamId}`)
    assert.equal(refusedPage.flash?.error, 'Access denied')
    await db.assertMissing('account_invitations', { email: 'friend@example.test' })
    assert.isEmpty(await listMessagesTo('friend@example.test'))
  })
})
