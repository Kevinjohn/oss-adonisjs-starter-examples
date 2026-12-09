import { test } from '@japa/runner'
import limiter from '@adonisjs/limiter/services/main'
import { UserFactory } from '#database/factories/user_factory'
import { clearMailbox, requireLinkSentTo } from '#tests/helpers/mailbox'
import { setupAccountDatabase } from '#tests/helpers/account_database'
import { InertiaSession } from '#tests/helpers/inertia_session'

const password = 'InvitationPass123!'

test.group('invitation acceptance', (group) => {
  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    await clearMailbox()
    return async () => {
      await cleanup()
    }
  })

  test('accepting another account invitation ends the browser’s previous session', async ({
    assert,
    db,
  }) => {
    const owner = await UserFactory.merge({ email: 'owner@example.test', password }).create()
    const previous = await UserFactory.merge({ email: 'previous@example.test', password }).create()
    const ownerSession = new InertiaSession()
    await ownerSession.login(owner.email, password)
    await ownerSession.readProps('/teams')
    const team = await ownerSession.request('/teams', { name: 'Rockets' })
    const teamId = Number(team.headers.get('location')!.split('/').at(-1))
    await ownerSession.readProps(`/teams/${teamId}`)
    await ownerSession.request(`/teams/${teamId}/invitations`, {
      email: 'invitee@example.test',
      role: 'viewer',
    })

    const invitationPath = new URL(await requireLinkSentTo('invitee@example.test')).pathname
    const browser = new InertiaSession()
    await browser.login(previous.email, password)
    await db.assertHas('account_sessions', { user_id: previous.id })
    await browser.readProps(invitationPath)
    const accepted = await browser.request(invitationPath, {
      fullName: 'Invited User',
      password,
      passwordConfirmation: password,
    })
    assert.equal(accepted.status, 302)
    assert.equal(accepted.headers.get('location'), '/login')
    await db.assertHas('users', { email: 'invitee@example.test' })
    await db.assertMissing('account_sessions', { user_id: previous.id })

    const loginPage = await browser.request('/login')
    assert.equal(loginPage.status, 200)
    const dashboard = await browser.request('/dashboard')
    assert.equal(dashboard.headers.get('location'), '/login')
    await db.assertHas('users', { id: previous.id })
  })
})
