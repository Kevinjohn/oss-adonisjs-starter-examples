import { test } from '@japa/runner'
import limiter from '@adonisjs/limiter/services/main'
import User from '#models/user'
import { masqueradeOperatorEmails } from '#config/operators'
import { setupAccountDatabase } from '#tests/helpers/account_database'
import { FormSession } from '#tests/helpers/form_session'

const password = 'CombinedPass123!'

test.group('account kit and masquerade with soft delete', (group) => {
  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    return async () => {
      masqueradeOperatorEmails.clear()
      await cleanup()
    }
  })

  test('a soft-deleted account cannot sign in or be masqueraded as', async ({ assert }) => {
    masqueradeOperatorEmails.add('operator@example.test')
    const operator = await User.create({ email: 'operator@example.test', password })
    const member = await User.create({ email: 'member@example.test', password })
    await new FormSession().login(member.email, password)

    await member.delete()
    const loginUrl = new URL('/login', process.env.APP_URL).href
    const refusedLogin = new FormSession()
    await refusedLogin.request('/login')
    const refused = await refusedLogin.request(
      '/login',
      { email: member.email, password },
      'text/html',
      { referer: loginUrl }
    )
    assert.equal(refused.status, 302)
    assert.equal(refused.headers.get('location'), loginUrl)
    await refusedLogin.request('/login')
    assert.include(refusedLogin.html, 'The email or password is incorrect.')
    const refusedDashboard = await refusedLogin.request('/dashboard')
    assert.equal(refusedDashboard.status, 302)
    assert.equal(refusedDashboard.headers.get('location'), '/login')

    const session = new FormSession()
    await session.login(operator.email, password)
    await session.request('/masquerade/accounts')
    assert.notInclude(session.html, 'member@example.test')
    const started = await session.request('/masquerade/start', {
      _masqueradeContext: session.field('_masqueradeContext') ?? '',
      targetId: String(member.id),
      access: 'view',
    })
    assert.notEqual(started.headers.get('location'), '/dashboard')
    await session.request('/dashboard')
    assert.include(session.html, 'Signed in as <strong>operator@example.test</strong>')
  })
})
