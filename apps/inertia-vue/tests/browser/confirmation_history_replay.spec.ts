import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import { setupAccountDatabase } from '#tests/helpers/account_database'
import { masqueradeOperatorEmails } from '#services/masquerade_operators'

test.group('confirmation browser history replay', (group) => {
  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    return async () => {
      masqueradeOperatorEmails.clear()
      await cleanup()
    }
  })

  test('history cannot replay an earlier proof over a later confirmed note', async ({
    visit,
    assert,
  }) => {
    const password = 'HistoryPass123!'
    const page = await visit('/signup')
    await page.getByLabel('Email').fill('history-replay@example.test')
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByLabel('Confirm password').fill(password)
    await page.getByRole('button', { name: 'Create account' }).click()
    await page.waitForURL('**/dashboard')

    await page.goto('/settings/secure-note')
    await page.getByLabel('New note').fill('Action A')
    await page.getByLabel('Current password').fill(password)
    await page.getByRole('button', { name: 'Confirm password' }).click()
    await page.getByText('Confirmed note: Action A', { exact: true }).waitFor()
    const [firstDraft] = await db.from('pending_secure_notes')
    assert.equal(firstDraft.body, 'Action A')

    await page.goto('/dashboard')
    const secondTab = await page.context().newPage()
    try {
      await secondTab.goto(new URL('/settings/secure-note', page.url()).toString())
      await secondTab.getByLabel('New note').fill('Action B')
      await secondTab.getByLabel('Current password').fill(password)
      await secondTab.getByRole('button', { name: 'Confirm password' }).click()
      await secondTab.getByText('Confirmed note: Action B', { exact: true }).waitFor()
      const [laterDraft] = await db.from('pending_secure_notes')
      assert.equal(laterDraft.body, 'Action B')
      assert.notEqual(laterDraft.confirmation_id, firstDraft.confirmation_id)

      await page.goBack({ waitUntil: 'commit' })
      await page.locator('input[name="confirmationId"]').evaluate((input, confirmationId) => {
        const field = input as { setAttribute(name: string, value: string): void }
        field.setAttribute('value', confirmationId)
      }, firstDraft.confirmation_id)
      await page.getByRole('button', { name: 'Save confirmed note' }).click()
      await page.getByText('Confirm your password again before saving.', { exact: false }).waitFor()
      assert.deepEqual(await db.from('pending_secure_notes'), [laterDraft])
      assert.lengthOf(await db.from('secure_notes'), 0)

      await page.getByText('Confirmed note: Action B', { exact: true }).waitFor()
      await page.getByRole('button', { name: 'Save confirmed note' }).click()
      await page.getByText('Saved note: Action B', { exact: true }).waitFor()
      const saved = await db.from('secure_notes').select('user_id', 'body')
      assert.lengthOf(saved, 1)
      assert.equal(saved[0].body, 'Action B')
      assert.lengthOf(await db.from('pending_secure_notes'), 0)
    } finally {
      await secondTab.close()
    }
  })
})
