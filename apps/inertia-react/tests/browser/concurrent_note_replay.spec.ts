import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import User from '#models/user'
import { setupAccountDatabase } from '#tests/helpers/account_database'

const password = 'NotesPass123!'
type NoteResponse = { replayed: boolean; result: { noteId: number } }

test.group('concurrent note replay in the browser', (group) => {
  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    return cleanup
  })

  test('two tabs replay one captured submission concurrently', async ({ visit, assert }) => {
    const user = await User.create({ email: 'notes@example.test', password })
    const page = await visit('/login')
    await page.getByLabel('Email').fill(user.email)
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('heading', { name: 'Your dashboard is ready' }).waitFor()
    await page.getByRole('link', { name: 'Notes' }).click()
    await page.getByRole('heading', { name: 'Retry safe notes' }).waitFor()

    const capturedRequest = Promise.withResolvers<{ body: string; csrfToken: string }>()
    await page.route(
      '**/notes',
      async (route) => {
        capturedRequest.resolve({
          body: route.request().postData()!,
          csrfToken: route.request().headers()['x-csrf-token'],
        })
        await route.abort('aborted')
      },
      { times: 1 }
    )

    await page.getByLabel('Note').fill('Concurrent browser note')
    await page.getByRole('button', { name: 'Create and retry' }).click()
    const submission = await capturedRequest.promise
    await page.getByRole('button', { name: 'Retry submission' }).waitFor()

    const secondTab = await page.context().newPage()
    try {
      await secondTab.goto('/notes')
      await secondTab.getByRole('heading', { name: 'Retry safe notes' }).waitFor()

      const bothRequestsArrived = Promise.withResolvers<void>()
      let arrivals = 0
      await page.context().route('**/notes', async (route) => {
        arrivals += 1
        if (arrivals === 2) bothRequestsArrived.resolve()
        await bothRequestsArrived.promise
        await route.continue()
      })

      try {
        const sendCapturedRequest = (target: typeof page) =>
          target.evaluate(async ({ body, csrfToken }) => {
            const response = await fetch('/notes', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken },
              body,
            })
            const result = (await response.json()) as NoteResponse
            return { status: response.status, result }
          }, submission)

        const [first, second] = await Promise.all([
          sendCapturedRequest(page),
          sendCapturedRequest(secondTab),
        ])
        assert.deepEqual([first.status, second.status], [201, 201])
        assert.deepEqual([first.result.replayed, second.result.replayed].sort(), [false, true])
        assert.equal(first.result.result.noteId, second.result.result.noteId)
      } finally {
        await page.context().unroute('**/notes')
      }

      assert.deepEqual(await db.from('notes').where('user_id', user.id).select('body'), [
        { body: 'Concurrent browser note' },
      ])

      await page.getByRole('button', { name: 'Retry submission' }).click()
      await page.getByText(/retry returned the same result/).waitFor()
      assert.deepEqual(await page.locator('[data-note-id]').allTextContents(), [
        'Concurrent browser note',
      ])
      await page.reload()
      await page.locator('[data-note-id]').first().waitFor()
      assert.deepEqual(await page.locator('[data-note-id]').allTextContents(), [
        'Concurrent browser note',
      ])
      const noteRows = await db.from('notes').where('user_id', user.id)
      assert.equal(noteRows.length, 1)
      const receiptCount = await db.from('request_receipts').count('* as total')
      assert.equal(receiptCount[0].total, 1)
    } finally {
      await secondTab.close()
    }
  })
})
