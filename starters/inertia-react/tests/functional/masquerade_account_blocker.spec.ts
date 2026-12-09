import assert from 'node:assert/strict'
import { test } from '@japa/runner'
import limiter from '@adonisjs/limiter/services/main'
import { UserFactory } from '#database/factories/user_factory'
import type User from '#models/user'
import { clearMailbox, requireLinkSentTo, listMessagesTo } from '#tests/helpers/mailbox'
import { masqueradeOperatorEmails } from '#config/operators'
import { setupAccountDatabase } from '#tests/helpers/account_database'
import { InertiaSession } from '#tests/helpers/inertia_session'

const password = 'CombinedPass123!'

type AccountsProps = { mode: { contextToken: string } }

test.group('Masquerade account blocker on actor-owned Inertia routes', (group) => {
  async function createActingSession(access: 'view' | 'edit') {
    masqueradeOperatorEmails.add('operator@example.test')
    const actor = await UserFactory.merge({ email: 'operator@example.test', password }).create()
    const target = await UserFactory.merge({ email: 'target@example.test', password }).create()
    const session = new InertiaSession()
    await session.login(actor.email, password)
    await startMasquerade(session, target, access)
    return { actor, target, session }
  }

  async function startMasquerade(session: InertiaSession, target: User, access: 'view' | 'edit') {
    const page = await session.readProps<AccountsProps>('/masquerade/accounts')
    const started = await session.request('/masquerade/start', {
      _masqueradeContext: page.mode.contextToken,
      targetId: String(target.id),
      access,
    })
    assert.equal(started.headers.get('location'), '/dashboard')
  }

  async function createInvitation(session: InertiaSession) {
    await session.readProps('/teams')
    const created = await session.request('/teams', { name: 'Rockets' })
    const teamId = Number(created.headers.get('location')!.split('/').at(-1))
    await session.readProps(`/teams/${teamId}`)
    await session.request(`/teams/${teamId}/invitations`, {
      email: 'new-member@example.test',
      role: 'viewer',
    })
    return { teamId, path: new URL(await requireLinkSentTo('new-member@example.test')).pathname }
  }

  async function assertBlocked(response: Response) {
    assert.equal(response.status, 403)
    assert.deepEqual(await response.json(), {
      errors: [
        {
          code: 'E_MASQUERADE_ACTION_BLOCKED',
          message: 'Action is blocked while masquerading',
          blockedBy: 'sensitive',
        },
      ],
    })
  }

  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    await clearMailbox()
    const originalOperators = [...masqueradeOperatorEmails]
    masqueradeOperatorEmails.clear()
    return async () => {
      masqueradeOperatorEmails.clear()
      for (const email of originalOperators) masqueradeOperatorEmails.add(email)
      await cleanup()
    }
  })

  test('blocks the account deletion form in view mode', async ({ db }) => {
    const { actor, target, session } = await createActingSession('view')
    await assertBlocked(await session.request('/account/delete'))
    await db.assertHas('users', { id: actor.id, deleted_at: null })
    await db.assertHas('users', { id: target.id, deleted_at: null })
  })

  test('blocks account deletion in view mode', async ({ db }) => {
    const { actor, target, session } = await createActingSession('view')
    await assertBlocked(await session.request('/account/delete', {}))
    await db.assertHas('users', { id: actor.id, deleted_at: null })
    await db.assertHas('users', { id: target.id, deleted_at: null })
  })

  test('blocks the actor team list in view mode', async ({ db }) => {
    const { actor, target, session } = await createActingSession('view')
    await assertBlocked(await session.request('/teams'))
    await db.assertHas('users', { id: actor.id, deleted_at: null })
    await db.assertHas('users', { id: target.id, deleted_at: null })
  })

  test('blocks team creation in edit mode', async ({ db }) => {
    const { actor, target, session } = await createActingSession('edit')
    await assertBlocked(await session.request('/teams', { name: 'Should not exist' }))
    await db.assertCount('teams', 0)
    await db.assertHas('users', { id: actor.id, deleted_at: null })
    await db.assertHas('users', { id: target.id, deleted_at: null })
  })

  test('blocks invitation inspection in view mode', async ({ db }) => {
    masqueradeOperatorEmails.add('operator@example.test')
    const actor = await UserFactory.merge({ email: 'operator@example.test', password }).create()
    const target = await UserFactory.merge({ email: 'target@example.test', password }).create()
    const session = new InertiaSession()
    await session.login(actor.email, password)
    const { path } = await createInvitation(session)
    await startMasquerade(session, target, 'view')

    await assertBlocked(await session.request(path))
    await db.assertHas('users', { id: actor.id, deleted_at: null })
    await db.assertHas('users', { id: target.id, deleted_at: null })
  })

  test('blocks invitation acceptance in view mode', async ({ db }) => {
    masqueradeOperatorEmails.add('operator@example.test')
    const actor = await UserFactory.merge({ email: 'operator@example.test', password }).create()
    const target = await UserFactory.merge({ email: 'target@example.test', password }).create()
    const session = new InertiaSession()
    await session.login(actor.email, password)
    const { path } = await createInvitation(session)
    await startMasquerade(session, target, 'view')

    await assertBlocked(await session.request(path, { password, passwordConfirmation: password }))
    await db.assertMissing('users', { email: 'new-member@example.test', deleted_at: null })
    await db.assertHas('users', { id: actor.id, deleted_at: null })
    await db.assertHas('users', { id: target.id, deleted_at: null })
  })

  test('blocks team invitation in edit mode', async ({ db }) => {
    masqueradeOperatorEmails.add('operator@example.test')
    const actor = await UserFactory.merge({ email: 'operator@example.test', password }).create()
    const target = await UserFactory.merge({ email: 'target@example.test', password }).create()
    const session = new InertiaSession()
    await session.login(actor.email, password)
    await session.readProps('/teams')
    const created = await session.request('/teams', { name: 'Rockets' })
    const teamId = Number(created.headers.get('location')!.split('/').at(-1))
    await startMasquerade(session, target, 'edit')

    await assertBlocked(
      await session.request(`/teams/${teamId}/invitations`, {
        email: 'friend@example.test',
        role: 'viewer',
      })
    )
    assert.deepEqual(await listMessagesTo('friend@example.test'), [])
    await db.assertHas('users', { id: actor.id, deleted_at: null })
    await db.assertHas('users', { id: target.id, deleted_at: null })
  })
})
