import { randomBytes } from 'node:crypto'
import logger from '@adonisjs/core/services/logger'
import { captureApplicationLogs } from '#tests/helpers/log_capture'
import { test } from '@japa/runner'
import { SESSION_ONLY, isSessionStrategy } from '#tests/helpers/strategy'
import { truncateDatabase } from '#tests/helpers/database'

test.group('Proof headers', (group) => {
  group.each.setup(truncateDatabase)

  test('proof requests and malformed submissions never log their path tokens', async ({
    client,
    assert,
    cleanup,
  }) => {
    const capture = captureApplicationLogs()
    cleanup(capture.restore)
    const marker = 'proof-log-capture-control'
    logger.info(marker)
    const secrets: string[] = []
    for (const proof of [
      {
        family: 'password-reset',
        inspect: (token: string) => client.visit('auth.password_resets.inspect', { token }),
        complete: (token: string) => client.visit('auth.password_resets.complete', { token }),
      },
      {
        family: 'email-verification',
        inspect: (token: string) => client.visit('auth.email_verifications.inspect', { token }),
        complete: (token: string) => client.visit('auth.email_verifications.complete', { token }),
      },
      {
        family: 'email-change',
        inspect: (token: string) =>
          client.visit('auth.email_changes.inspect_email_change', { token }),
        complete: (token: string) =>
          client.visit('auth.email_changes.complete_email_change', { token }),
      },
      {
        family: 'invitations',
        inspect: (token: string) => client.visit('auth.invitations.inspect', { token }),
        complete: (token: string) => client.visit('auth.invitations.accept', { token }),
      },
      {
        family: 'social-verification',
        inspect: (token: string) => client.visit('auth.social_auth.verification_entry', { token }),
      },
    ]) {
      const token = randomBytes(40).toString('base64url')
      secrets.push(token)
      const path = `/api/v1/auth/${proof.family}/${token}`
      const response = await proof.inspect(token)
      assert.isBelow(response.status(), 500)
      const request = proof.complete ? proof.complete(token) : client.post(path)
      const rejected = await request.unsafeJson('{"password":')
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
