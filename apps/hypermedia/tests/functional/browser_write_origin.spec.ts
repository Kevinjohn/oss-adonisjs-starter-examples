import { test } from '@japa/runner'
import router from '@adonisjs/core/services/router'
import User from '#models/user'
import { setupAccountDatabase } from '#tests/helpers/account_database'
import { FormSession } from '#tests/helpers/form_session'

test.group('browser write origin', () => {
  test('every write route checks the browser origin first; only proof forms accept a null origin', ({
    assert,
  }) => {
    const proofForms = [
      '/verify-email/:token',
      '/reset-password/:token',
      '/confirm-email/:token',
      '/invitation/:token',
    ]
    const writes = Object.values(router.toJSON())
      .flat()
      .filter((route) => route.methods.some((method) => !['GET', 'HEAD'].includes(method)))
    assert.includeMembers(
      writes.map((route) => route.pattern),
      proofForms
    )
    for (const route of writes) {
      // Router middleware runs on every route first; route and group middleware follow it.
      const [first] = [...route.middleware.all()].filter(
        (entry) => typeof entry === 'function' || 'args' in entry
      )
      assert.deepInclude(
        first,
        {
          name: 'browserWriteOrigin',
          args: proofForms.includes(route.pattern) ? { proofForm: true } : undefined,
        },
        route.pattern
      )
    }
  })

  test('forwarded headers never authorize a browser write or hide a same-origin request', async ({
    assert,
    db,
  }) => {
    const password = 'BrowserOrigin123!'
    const user = await User.create({ email: 'origin-matrix@example.test', password })
    const session = new FormSession()
    await session.login(user.email, password)
    const forwarded = {
      'x-forwarded-host': 'other.example.test',
      'x-forwarded-proto': 'https',
      'x-forwarded-for': '10.0.0.1',
    }
    const note = { body: 'Private note', commandId: 'write-1', requestKey: 'key-1' }
    const write = (headers: Record<string, string>) =>
      session.request('/notes', note, 'application/json', { ...forwarded, ...headers })

    const refusedHeaders: Record<string, string>[] = [
      { 'origin': 'null', 'sec-fetch-site': 'same-origin' },
      { 'origin': 'https://other.example.test', 'sec-fetch-site': 'same-origin' },
      { 'sec-fetch-site': 'same-site' },
      { 'sec-fetch-site': 'cross-site' },
    ]
    for (const metadata of refusedHeaders) {
      const rejected = await write(metadata)
      assert.equal(rejected.status, 403)
      assert.deepEqual(await rejected.json(), {
        errors: [{ code: 'E_ORIGIN_GUARD_REJECTED', message: 'Cross-site request rejected.' }],
      })
      await db.assertEmpty('notes')
      await db.assertEmpty('request_receipts')
    }

    const accepted = await write({ 'sec-fetch-site': 'same-origin' })
    assert.equal(accepted.status, 201)
    const receipt = (await accepted.json()) as { replayed: boolean; result: { noteId: number } }
    assert.isFalse(receipt.replayed)
    const replay = await write({})
    assert.equal(replay.status, 201)
    assert.deepEqual(await replay.json(), { replayed: true, result: receipt.result })
    await db.assertHas('notes', { id: receipt.result.noteId, user_id: user.id, body: note.body })
    await db.assertCount('notes', 1)
    await db.assertCount('request_receipts', 1)
  }).setup(setupAccountDatabase)
})
