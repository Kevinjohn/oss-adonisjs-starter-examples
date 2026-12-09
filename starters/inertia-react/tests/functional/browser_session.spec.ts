import { test } from '@japa/runner'
import app from '@adonisjs/core/services/app'
import emitter from '@adonisjs/core/services/emitter'
import { SessionCollection } from '@adonisjs/session'
import database from '@adonisjs/lucid/services/db'
import { UserFactory } from '#database/factories/user_factory'
import { setupAccountDatabase } from '#tests/helpers/account_database'
import { InertiaSession } from '#tests/helpers/inertia_session'

test.group('browser session', (group) => {
  async function requestWithSession(request: () => Promise<Response>) {
    let sessionId: string | undefined
    const unsubscribe = emitter.on('session:committed', ({ session }) => {
      sessionId = session.sessionId
    })
    try {
      const response = await request()
      if (!sessionId) throw new Error('Expected the HTTP request to commit a session')
      return { response, sessionId }
    } finally {
      unsubscribe()
    }
  }

  group.each.setup(setupAccountDatabase)

  test('a stale credential clears the registry sign-in and the browser session', async ({
    assert,
    db,
  }) => {
    const password = 'BrowserPass123!'
    const user = await UserFactory.merge({ email: 'reader@example.test', password }).create()
    const browser = new InertiaSession()
    await browser.login(user.email, password)
    const { response: dashboard, sessionId: staleId } = await requestWithSession(() =>
      browser.request('/dashboard')
    )
    assert.equal(dashboard.status, 200)

    const sessions = await app.container.make(SessionCollection)
    assert.exists(await sessions.get(staleId))
    await db.assertHas('account_sessions', { user_id: user.id })
    // Simulate an older revision with its registry row still present.
    await database.from('users').where('id', user.id).update({
      credentials_changed_at: '2025-01-01T00:00:00.000Z',
    })

    const { response: refused, sessionId: renewedId } = await requestWithSession(() =>
      browser.request('/dashboard')
    )
    assert.equal(refused.status, 302)
    assert.equal(refused.headers.get('location'), '/login')
    assert.notEqual(renewedId, staleId)
    assert.isNull(await sessions.get(staleId))
    await db.assertMissing('account_sessions', { user_id: user.id })
    const loginPage = await browser.readPage('/login')
    // Inertia serializes the history directive beside props on the page object.
    assert.isTrue((loginPage as { clearHistory?: boolean }).clearHistory)

    await browser.login(user.email, password)
    const recovered = await browser.request('/dashboard')
    assert.equal(recovered.status, 200)
    const signedOut = await browser.request('/logout', {})
    assert.equal(signedOut.status, 302)
    assert.equal(signedOut.headers.get('location'), '/login')
    await db.assertMissing('account_sessions', { user_id: user.id })
  })
})
