import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import { errors, requestDeduplicator } from '@kevinjohn/adonisjs-request-deduplication'
import User from '#models/user'
import { truncateDatabase } from '#tests/helpers/database'
import { responseBody } from '#tests/helpers/response_body'
import { grantAdmittedOwner } from '#tests/helpers/admission'

test.group('guarded notes', (group) => {
  group.each.setup(truncateDatabase)

  test('the same command returns its first note and writes once for the raw account', async ({
    db: dbAssert,
    assert,
    client,
  }) => {
    const user = await User.create({ email: 'notes@example.test', password: 'NotesPass123!' })
    await grantAdmittedOwner(user)
    const token = await User.accessTokens.create(user)
    const bearer = token.value!.release()
    const input = { body: 'Remember the meeting', commandId: 'notes-1', requestKey: 'attempt-1' }
    for (const invalid of [
      { body: ' \t\n' },
      { body: 42 },
      { commandId: '' },
      { commandId: 42 },
      { requestKey: '' },
      { requestKey: 42 },
    ]) {
      const rejected = await client
        .post('/api/v1/notes')
        .bearerToken(bearer)
        .unsafeJson({ ...input, ...invalid })
      assert.equal(rejected.status(), 400)
      assert.deepEqual(rejected.body(), {
        error: 'body, commandId, and requestKey are required strings',
      })
    }
    await dbAssert.assertCount('notes', 0)
    await dbAssert.assertCount('request_receipts', 0)
    const first = await client.post('/api/v1/notes').bearerToken(bearer).json(input)
    const replay = await client.post('/api/v1/notes').bearerToken(bearer).json(input)

    assert.equal(first.status(), 201)
    assert.equal(replay.status(), 201)
    assert.isFalse(first.body().replayed)
    assert.isAbove(first.body().result.noteId, 0)
    assert.deepEqual(replay.body(), { replayed: true, result: first.body().result })
    const otherUser = await User.create({
      email: 'other-notes@example.test',
      password: 'NotesPass123!',
    })
    await grantAdmittedOwner(otherUser)
    const otherToken = await User.accessTokens.create(otherUser)
    const other = await client
      .post('/api/v1/notes')
      .bearerToken(otherToken.value!.release())
      .json(input)
    assert.equal(other.status(), 201)
    assert.isFalse(other.body().replayed)
    assert.notEqual(other.body().result.noteId, first.body().result.noteId)
    await dbAssert.assertCount('notes', 2)
    await dbAssert.assertHas('notes', {
      id: first.body().result.noteId,
      user_id: user.id,
      body: input.body,
    })
    await dbAssert.assertHas('notes', {
      id: other.body().result.noteId,
      user_id: otherUser.id,
      body: input.body,
    })
    await dbAssert.assertCount('request_receipts', 2)

    await db.from('notes').where('id', first.body().result.noteId).delete()
    const afterDelete = await client.post('/api/v1/notes').bearerToken(bearer).json(input)
    assert.equal(afterDelete.status(), 201)
    assert.deepEqual(afterDelete.body(), replay.body())
    await dbAssert.assertMissing('notes', { user_id: user.id })
  })

  test('revoked admission refuses a previously completed command without disclosing its result', async ({
    client,
    assert,
    db: dbAssert,
  }) => {
    const user = await User.create({
      email: 'previously-admitted@example.test',
      password: 'NotesPass123!',
    })
    await grantAdmittedOwner(user)
    const token = await User.accessTokens.create(user)
    const bearer = token.value!.release()
    const input = { body: 'Private note', commandId: 'original', requestKey: 'attempt' }
    const write = () => client.post('/api/v1/notes').bearerToken(bearer).json(input)
    const created = await write()
    created.assertStatus(201)
    assert.isFalse(created.body().replayed)
    const receipts = await db.from('request_receipts')
    const notes = await db.from('notes')
    await dbAssert.assertCount('request_receipts', 1)
    await dbAssert.assertCount('notes', 1)
    assert.notInclude(JSON.stringify(receipts), input.body)

    await db
      .from('account_admissions')
      .where('user_id', user.id)
      .update({ approval_status: 'revoked' })
    const refused = await write()
    refused.assertStatus(403)
    assert.equal(
      responseBody<{ errors: Array<{ code: string }> }>(refused).errors[0].code,
      'E_ACCOUNT_KIT_ADMISSION_REQUIRED'
    )
    assert.notProperty(refused.body(), 'result')
    assert.notInclude(JSON.stringify(refused.body()), input.body)
    assert.deepEqual(await db.from('notes'), notes)
    assert.deepEqual(await db.from('request_receipts'), receipts)

    await db
      .from('account_admissions')
      .where('user_id', user.id)
      .update({ approval_status: 'approved' })
    const replay = await write()
    replay.assertStatus(201)
    assert.deepEqual(replay.body(), { replayed: true, result: created.body().result })
    assert.deepEqual(await db.from('notes'), notes)
    assert.deepEqual(await db.from('request_receipts'), receipts)
  })

  test('an operator can recover one orphaned receipt so the same bearer request writes once', async ({
    assert,
    client,
  }) => {
    const user = await User.create({ email: 'notes@example.test', password: 'NotesPass123!' })
    await grantAdmittedOwner(user)
    const token = await User.accessTokens.create(user)
    const bearer = token.value!.release()
    const input = {
      body: 'Remember the meeting',
      commandId: 'orphaned-note',
      requestKey: 'attempt-1',
    }
    const unrelated = {
      body: 'Remember the appointment',
      commandId: 'other-note',
      requestKey: 'attempt-2',
    }
    const connection = db.connection()
    for (const { body, commandId, requestKey } of [input, unrelated]) {
      const trx = await connection.transaction()
      try {
        await assert.rejects(
          () =>
            requestDeduplicator.executeIn(
              trx,
              {
                name: 'notes.create',
                replayVisibility: 'covered-by-access',
                authorizeAccess() {},
                async authorizeExecute({ trx: hostTransaction }) {
                  // Model a host that commits the reservation before any note work runs.
                  await hostTransaction.commit()
                },
                async work() {
                  assert.fail('Note work must not run after the host commits')
                },
              },
              {
                actorId: String(user.id),
                scopeId: String(user.id),
                payload: { body },
                requestIdentity: { commandId, requestKey },
              }
            ),
          errors.E_TRANSACTION_LOST
        )
      } finally {
        if (!trx.isCompleted) await trx.rollback()
      }
    }

    const blocked = await client.post('/api/v1/notes').bearerToken(bearer).json(input)
    assert.equal(blocked.status(), 409)
    assert.lengthOf(await connection.from('notes'), 0)

    const completed = await client.post('/api/v1/notes').bearerToken(bearer).json({
      body: 'Already written',
      commandId: 'completed-note',
      requestKey: 'attempt-3',
    })
    assert.equal(completed.status(), 201)
    const receipts = await connection.from('request_receipts')
    assert.lengthOf(receipts, 3)
    const orphan = await connection
      .from('request_receipts')
      .where('command_id', input.commandId)
      .firstOrFail()
    assert.equal(orphan.state, 'pending')
    const confirmedOrphanId = String(orphan.id)
    assert.match(confirmedOrphanId, /^[0-9a-f-]{36}$/)
    const recovered = await requestDeduplicator.recoverPendingReceipt(
      db.connection(),
      confirmedOrphanId
    )
    assert.isTrue(recovered)
    assert.sameDeepMembers(
      await connection.from('request_receipts'),
      receipts.filter((receipt) => receipt.id !== orphan.id)
    )

    const retried = await client.post('/api/v1/notes').bearerToken(bearer).json(input)
    const replay = await client.post('/api/v1/notes').bearerToken(bearer).json(input)
    assert.equal(retried.status(), 201)
    assert.isFalse(retried.body().replayed)
    assert.equal(replay.status(), 201)
    assert.deepEqual(replay.body(), { replayed: true, result: retried.body().result })
    assert.deepEqual(await connection.from('notes').select('id', 'user_id', 'body').orderBy('id'), [
      { id: completed.body().result.noteId, user_id: user.id, body: 'Already written' },
      { id: retried.body().result.noteId, user_id: user.id, body: input.body },
    ])
  })

  test('query inputs preserve whitespace in the note and receipt identifiers', async ({
    db: dbAssert,
    assert,
    client,
  }) => {
    const user = await User.create({ email: 'notes@example.test', password: 'NotesPass123!' })
    await grantAdmittedOwner(user)
    const token = await User.accessTokens.create(user)
    const input = {
      body: '  Remember the meeting  ',
      commandId: ' notes-1 ',
      requestKey: ' attempt-1 ',
    }
    // Query parameters reach the controller without the body parser's whitespace trimming.
    const created = await client.post('/api/v1/notes').bearerToken(token.value!.release()).qs(input)
    assert.equal(created.status(), 201)
    await dbAssert.assertCount('notes', 1)
    await dbAssert.assertHas('notes', { body: input.body })
    await dbAssert.assertCount('request_receipts', 1)
    await dbAssert.assertHas('request_receipts', {
      command_id: input.commandId,
      request_key: input.requestKey,
    })
  })
})
