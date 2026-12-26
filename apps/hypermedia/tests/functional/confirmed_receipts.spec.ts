import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import confirmations from '@kevinjohn/adonisjs-confirm-action-with-password/services/main'
import { errors } from '@kevinjohn/adonisjs-confirm-action-with-password'
import { requestDeduplicator } from '@kevinjohn/adonisjs-request-deduplication'
import User from '#models/user'
import { buildNoteRequest } from '#services/secure_notes'
import { setupAccountDatabase } from '#tests/helpers/account_database'

test.group('password-confirmed receipts', (group) => {
  group.each.setup(setupAccountDatabase)

  test('requiring confirmation before receipt lookup keeps a spent or expired proof from replaying a write', async ({
    assert,
    db: dbAssert,
  }) => {
    const password = 'ConfirmedReceipt123!'
    const user = await User.create({ email: 'receipt@example.test', password })
    const { credential } = await kit.authentication.login(
      { email: user.email, password, clientKey: 'receipt-test' },
      {
        strategy: 'session',
        name: 'web',
        async establish(userId, revision, sessionHandle) {
          return { userId, revision, sessionHandle }
        },
        async terminate() {},
      }
    )
    const request = buildNoteRequest(user.id, 'Confidential text')
    const issue = () => confirmations.confirmPassword(credential, { ...request, password })
    // The host checks a fresh proof even for a replay. Execution-only authorization would skip it.
    const save = (confirmationId: string) =>
      confirmations.withConfirmation(
        credential,
        { ...request, confirmationId },
        async ({ account, trx }) =>
          requestDeduplicator.executeIn(
            trx,
            {
              name: 'secure-notes.create',
              replayVisibility: 'covered-by-access',
              authorizeAccess({ actorId, scopeId }) {
                assert.equal(actorId, String(account.id))
                assert.equal(scopeId, request.scope)
              },
              async work({ trx: write, payload }) {
                await write
                  .table('secure_notes')
                  .insert({ user_id: account.id, body: payload.body })
                return { saved: true }
              },
            },
            {
              actorId: String(account.id),
              scopeId: request.scope,
              requestIdentity: { commandId: 'save-note', requestKey: 'first-attempt' },
              payload: request.intent,
            }
          )
      )

    const first = await issue()
    assert.deepEqual(await save(first.confirmationId), { replayed: false, result: { saved: true } })
    const receipts = await db.from('request_receipts')
    await dbAssert.assertCount('request_receipts', 1)
    const serialized = JSON.stringify(receipts)
    for (const secret of [password, first.confirmationId, request.intent.body]) {
      assert.notInclude(serialized, secret)
    }
    await assert.rejects(() => save(first.confirmationId), errors.E_PASSWORD_CONFIRMATION_REQUIRED)

    const expired = await issue()
    await db
      .from('password_confirmations')
      .where('id', expired.confirmationId)
      .update({ verified_at: 1, issued_at: 1, expires_at: 2 })
    await assert.rejects(
      () => save(expired.confirmationId),
      errors.E_PASSWORD_CONFIRMATION_REQUIRED
    )
    await dbAssert.assertHas('password_confirmations', {
      id: expired.confirmationId,
      consumed_at: null,
    })
    assert.deepEqual(await db.from('request_receipts'), receipts)

    const fresh = await issue()
    assert.deepEqual(await save(fresh.confirmationId), { replayed: true, result: { saved: true } })
    await dbAssert.assertCount('secure_notes', 1)
    await dbAssert.assertHas('secure_notes', { user_id: user.id, body: request.intent.body })
    assert.deepEqual(await db.from('request_receipts'), receipts)
  })
})
