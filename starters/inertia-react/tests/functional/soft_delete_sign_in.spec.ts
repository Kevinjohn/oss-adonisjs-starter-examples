import { test } from '@japa/runner'
import limiter from '@adonisjs/limiter/services/main'
import { UserFactory } from '#database/factories/user_factory'
import { masqueradeOperatorEmails } from '#config/operators'
import { setupAccountDatabase } from '#tests/helpers/account_database'
import { InertiaSession } from '#tests/helpers/inertia_session'

const password = 'CombinedPass123!'

type AccountsProps = { mode: { contextToken: string }; accounts: { email: string }[] }

test.group('account kit and masquerade with soft delete', (group) => {
  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    const originalOperators = [...masqueradeOperatorEmails]
    masqueradeOperatorEmails.clear()
    return async () => {
      masqueradeOperatorEmails.clear()
      for (const email of originalOperators) masqueradeOperatorEmails.add(email)
      await cleanup()
    }
  })

  test('a soft-deleted account cannot sign in or be masqueraded as', async ({ assert }) => {
    masqueradeOperatorEmails.add('operator@example.test')
    const operator = await UserFactory.merge({ email: 'operator@example.test', password }).create()
    const member = await UserFactory.merge({ email: 'member@example.test', password }).create()
    await new InertiaSession().login(member.email, password)

    await member.delete()
    await assert.rejects(() => new InertiaSession().login(member.email, password))

    const session = new InertiaSession()
    await session.login(operator.email, password)
    const page = await session.readProps<AccountsProps>('/masquerade/accounts')
    assert.notInclude(
      page.accounts.map((account) => account.email),
      'member@example.test'
    )
    const started = await session.request('/masquerade/start', {
      _masqueradeContext: page.mode.contextToken,
      targetId: String(member.id),
      access: 'view',
    })
    assert.notEqual(started.headers.get('location'), '/dashboard')
    const dashboard = await session.readProps<{ user?: { email: string } }>('/dashboard')
    assert.equal(dashboard.user?.email, 'operator@example.test')
  })
})
