import { randomBytes } from 'node:crypto'
import logger from '@adonisjs/core/services/logger'
import { captureApplicationLogs } from '#tests/helpers/log_capture'
import { test } from '@japa/runner'
import { SESSION_ONLY, isSessionStrategy } from '#tests/helpers/strategy'
import { truncateDatabase } from '#tests/helpers/database'

test.group('Proof headers', (group) => {
  group.each.setup(truncateDatabase)

  test('proof GET and malformed POST never log their path tokens', async ({
    client,
    assert,
    cleanup,
  }) => {
    const capture = captureApplicationLogs()
    cleanup(capture.restore)
    const marker = 'proof-log-capture-control'
    logger.info(marker)
    const secrets: string[] = []
    for (const family of [
      'password-reset',
      'email-verification',
      'email-change',
      'invitations',
      'social-verification',
    ]) {
      const token = randomBytes(40).toString('base64url')
      secrets.push(token)
      const path = `/api/v1/auth/${family}/${token}`
      const response = await client.get(path)
      assert.isBelow(response.status(), 500)
      const rejected = await client.post(path).unsafeJson('{"password":')
      assert.isBelow(rejected.status(), 500)
    }
    const output = capture.messages.join('\n')
    assert.include(output, marker)
    for (const token of secrets) assert.notInclude(output, token)
  })

  test('malformed proof submission still receives private-cache and referrer headers', async ({
    client,
    assert,
  }) => {
    const malformed = await client
      .post('/api/v1/auth/email-verification/malformed-proof')
      .unsafeJson('{"password":')
    assert.equal(malformed.status(), 400)
    assert.equal(malformed.header('cache-control'), 'no-store')
    assert.equal(malformed.header('referrer-policy'), 'no-referrer')
  })

  test('session CSRF rejection on a proof POST retains private response headers', async ({
    client,
    assert,
  }) => {
    const rejected = await client
      .post('/api/v1/auth/password-reset/invalid-proof')
      .header('x-csrf-token', 'invalid')
      .json({ password: 'NewPass123!', passwordConfirmation: 'NewPass123!' })
    assert.equal(rejected.status(), 403)
    assert.equal(rejected.header('cache-control'), 'no-store')
    assert.equal(rejected.header('referrer-policy'), 'no-referrer')
  }).skip(!isSessionStrategy, SESSION_ONLY)
})
