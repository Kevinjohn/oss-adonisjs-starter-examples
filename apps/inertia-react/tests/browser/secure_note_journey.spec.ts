import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'
import SecureNotesController from '#controllers/secure_notes_controller'
import { masqueradeOperatorEmails } from '#config/operators'
import { setupAccountDatabase } from '#tests/helpers/account_database'

const origin = process.env.APP_URL!

test.group('secure note confirmation', (group) => {
  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    return async () => {
      masqueradeOperatorEmails.clear()
      await cleanup()
    }
  })

  test('a signed-in user confirms a password before a durable note write', async ({
    visit,
    assert,
    db: dbAssert,
  }) => {
    const page = await visit('/signup')
    await page.getByLabel('Email').fill('note@example.test')
    await page.getByLabel('Password', { exact: true }).fill('SignupPass123!')
    await page.getByLabel('Confirm password').fill('SignupPass123!')
    await page.getByRole('button', { name: 'Create account' }).click()
    await page.waitForURL('**/dashboard')
    await page.goto('/settings/secure-note')
    await page.getByLabel('New note').fill('Remember  this')
    await page.getByLabel('Current password').fill('WrongPassword!')
    const rejected = page.waitForResponse(
      (response) =>
        response.url().endsWith('/settings/secure-note/confirm') &&
        response.request().method() === 'POST'
    )
    await page.getByRole('button', { name: 'Confirm password' }).click()
    await rejected
    await page.getByText('The password is incorrect.', { exact: false }).waitFor()
    await dbAssert.assertCount('secure_notes', 0)
    await page.goto('/settings/secure-note')
    await page.getByLabel('New note').fill('Remember  this')
    await page.getByLabel('Current password').fill('SignupPass123!')
    await page.getByRole('button', { name: 'Confirm password' }).click()
    await page.getByRole('button', { name: 'Save confirmed note' }).click()
    await page.getByText('Saved note: Remember this', { exact: false }).waitFor()
    await dbAssert.assertCount('secure_notes', 1)
    await dbAssert.assertHas('secure_notes', { body: 'Remember  this' }, 1)
    const [confirmation] = await db
      .from('password_confirmations')
      .select('account_session_id', 'consumed_at')
    assert.isNumber(confirmation.account_session_id)
    assert.isNotNull(confirmation.consumed_at)
    await page.goto('/settings/secure-note')
    assert.equal(await page.getByRole('button', { name: 'Save confirmed note' }).count(), 0)
    await page.getByLabel('New note').fill('Second note')
    await page.getByLabel('Current password').fill('SignupPass123!')
    await page.getByRole('button', { name: 'Confirm password' }).click()
    await page.getByRole('button', { name: 'Save confirmed note' }).waitFor()
    await page.getByLabel('New note').fill('Third note')
    await page.getByLabel('Current password').fill('WrongPassword!')
    await page.getByRole('button', { name: 'Confirm password' }).click()
    await page.getByText('The password is incorrect.', { exact: false }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Save confirmed note' }).count(), 0)
    await dbAssert.assertHas('secure_notes', { body: 'Remember  this' }, 1)
  })

  test('invalid inputs preserve the draft and an expired proof clears it without saving', async ({
    visit,
    assert,
    db: dbAssert,
  }) => {
    const password = 'SignupPass123!'
    const user = await User.create({ email: 'expired-note@example.test', password })
    const page = await visit('/login')
    await page.getByLabel('Email').fill(user.email)
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.waitForURL('**/dashboard')
    await page.goto('/settings/secure-note')

    await page.getByLabel('New note').fill('Pending note')
    await page.getByLabel('Current password').fill(password)
    await page.getByRole('button', { name: 'Confirm password' }).click()
    const save = page.getByRole('button', { name: 'Save confirmed note' })
    await save.waitFor()
    const [draft] = await db.from('pending_secure_notes')
    assert.equal(draft.body, 'Pending note')

    const body = page.getByLabel('New note')
    await body.evaluate((input) => {
      const field = input as { removeAttribute(name: string): void }
      field.removeAttribute('maxlength')
    })
    await body.fill('x'.repeat(501))
    await page.getByLabel('Current password').fill(password)
    await page.getByRole('button', { name: 'Confirm password' }).click()
    await page
      .getByText('Enter a note of 1 to 500 characters and your password.', { exact: false })
      .waitFor()
    await dbAssert.assertHas('pending_secure_notes', draft, 1)
    await dbAssert.assertCount('pending_secure_notes', 1)
    await dbAssert.assertCount('password_confirmations', 1)

    const confirmation = page.locator('input[name="confirmationId"]')
    await confirmation.evaluate((input) => {
      const field = input as { setAttribute(name: string, value: string): void }
      field.setAttribute('value', '')
    })
    await save.click()
    await page.getByText('Confirm your password again before saving.', { exact: true }).waitFor()
    await dbAssert.assertHas('pending_secure_notes', draft, 1)
    await dbAssert.assertCount('pending_secure_notes', 1)

    // Start the expiry check with the persisted draft after tampering with the previous form.
    await page.reload()
    assert.equal(await confirmation.inputValue(), draft.confirmation_id)
    const confirmationRow = () =>
      db.from('password_confirmations').where('id', draft.confirmation_id)
    for (const timestamps of [
      { verified_at: 2, issued_at: 2, expires_at: 2 },
      { verified_at: 2, issued_at: 1, expires_at: 3 },
      { verified_at: 2, issued_at: 2, expires_at: 3, consumed_at: 1 },
    ]) {
      await assert.rejects(
        () => confirmationRow().update(timestamps),
        /password_confirmation.*chronology/i
      )
    }
    await confirmationRow().update({ verified_at: 1, issued_at: 1, expires_at: 2 })
    const [submission] = await Promise.all([
      page.waitForRequest(
        (request) =>
          new URL(request.url()).pathname === '/settings/secure-note' && request.method() === 'POST'
      ),
      save.click(),
    ])
    assert.include(submission.postData() ?? '', draft.confirmation_id)
    await page
      .getByText('Confirmation expired or was already used. Confirm your password again.', {
        exact: false,
      })
      .waitFor()
    await dbAssert.assertCount('pending_secure_notes', 0)
    await dbAssert.assertCount('secure_notes', 0)
    await dbAssert.assertHas(
      'password_confirmations',
      { id: draft.confirmation_id, consumed_at: null },
      1
    )
  })

  test('a stale tab cannot save or discard a newer confirmation', async ({
    visit,
    db: dbAssert,
  }) => {
    const password = 'SignupPass123!'
    const page = await visit('/signup')
    await page.getByLabel('Email').fill('two-tabs@example.test')
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByLabel('Confirm password').fill(password)
    await page.getByRole('button', { name: 'Create account' }).click()
    await page.waitForURL('**/dashboard')

    await page.goto('/settings/secure-note')
    await page.getByLabel('New note').fill('Note from the first tab')
    await page.getByLabel('Current password').fill(password)
    await page.getByRole('button', { name: 'Confirm password' }).click()
    await page.getByText('Confirmed note: Note from the first tab', { exact: false }).waitFor()

    const secondTab = await page.context().newPage()
    try {
      await secondTab.goto(`${origin}/settings/secure-note`)
      await secondTab.getByLabel('New note').fill('Note from the second tab')
      await secondTab.getByLabel('Current password').fill(password)
      await secondTab.getByRole('button', { name: 'Confirm password' }).click()
      await secondTab
        .getByText('Confirmed note: Note from the second tab', { exact: false })
        .waitFor()

      await page.getByText('Confirmed note: Note from the first tab', { exact: false }).waitFor()
      await page.getByRole('button', { name: 'Save confirmed note' }).click()
      await page.getByText('Confirm your password again before saving.', { exact: false }).waitFor()
      await dbAssert.assertCount('secure_notes', 0)

      await secondTab.getByRole('button', { name: 'Save confirmed note' }).click()
      await secondTab.getByText('Saved note: Note from the second tab', { exact: false }).waitFor()
      await dbAssert.assertCount('secure_notes', 1)
      await dbAssert.assertHas('secure_notes', { body: 'Note from the second tab' }, 1)
    } finally {
      await secondTab.close()
    }
  })

  test('account deletion clears a pending secure note before the next sign-in', async ({
    visit,
    assert,
    db: dbAssert,
  }) => {
    const password = 'SignupPass123!'
    const firstUser = await User.create({ email: 'first-note@example.test', password })
    await User.create({ email: 'next-note@example.test', password })
    const page = await visit('/login')
    await page.getByLabel('Email').fill(firstUser.email)
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.waitForURL('**/dashboard')
    await page.goto('/settings/secure-note')
    await page.getByLabel('New note').fill('Private pending note')
    await page.getByLabel('Current password').fill(password)
    await page.getByRole('button', { name: 'Confirm password' }).click()
    await page.getByText('Confirmed note: Private pending note', { exact: false }).waitFor()

    await page.goto('/account/delete')
    await page.getByRole('button', { name: 'Delete my account' }).click()
    await page.waitForURL('**/login')
    await dbAssert.assertMissing('account_sessions', { user_id: firstUser.id })
    await dbAssert.assertCount('pending_secure_notes', 0)

    await page.getByLabel('Email').fill('next-note@example.test')
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.waitForURL('**/dashboard')
    await page.goto('/settings/secure-note')
    await page.getByLabel('New note').waitFor()
    assert.equal(await page.getByText('Private pending note', { exact: false }).count(), 0)
    assert.equal(await page.getByRole('button', { name: 'Save confirmed note' }).count(), 0)
  })

  test('a delayed save response cannot erase a newer confirmation', async ({
    visit,
    assert,
    db: dbAssert,
  }) => {
    const password = 'SignupPass123!'
    const page = await visit('/signup')
    await page.getByLabel('Email').fill('overlapping-notes@example.test')
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByLabel('Confirm password').fill(password)
    await page.getByRole('button', { name: 'Create account' }).click()
    await page.waitForURL('**/dashboard')

    await page.goto('/settings/secure-note')
    await page.getByLabel('New note').fill('First confirmed note')
    await page.getByLabel('Current password').fill(password)
    await page.getByRole('button', { name: 'Confirm password' }).click()
    await page.getByText('Confirmed note: First confirmed note', { exact: false }).waitFor()

    const secondTab = await page.context().newPage()
    const saveFinished = Promise.withResolvers<void>()
    const releaseResponse = Promise.withResolvers<void>()
    const update = SecureNotesController.prototype.update
    SecureNotesController.prototype.update = async function (ctx) {
      try {
        const result = await update.call(this, ctx)
        // Pause after the controller saves the note and before session middleware commits.
        saveFinished.resolve()
        await releaseResponse.promise
        return result
      } catch (error) {
        saveFinished.reject(error)
        throw error
      }
    }

    const firstResponse = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/settings/secure-note' &&
        response.request().method() === 'POST'
    )
    const firstSave = page.getByRole('button', { name: 'Save confirmed note' }).click()
    void firstSave.catch(saveFinished.reject)
    try {
      await Promise.race([
        saveFinished.promise,
        firstResponse.then((response) => {
          throw new Error(`Save responded with ${response.status()} before reaching the barrier`)
        }),
      ])
      await dbAssert.assertCount('secure_notes', 1)
      await dbAssert.assertHas('secure_notes', { body: 'First confirmed note' }, 1)
      await secondTab.goto(`${origin}/settings/secure-note`)
      await secondTab.getByLabel('New note').fill('Second confirmed note')
      await secondTab.getByLabel('Current password').fill(password)
      await secondTab.getByRole('button', { name: 'Confirm password' }).click()
      await secondTab.getByText('Confirmed note: Second confirmed note', { exact: false }).waitFor()

      releaseResponse.resolve()
      SecureNotesController.prototype.update = update
      await firstSave
      const response = await firstResponse
      assert.oneOf(response.status(), [302, 303])
      await page.getByText('Saved note: First confirmed note', { exact: false }).waitFor()

      await secondTab.reload()
      await secondTab.getByLabel('New note').waitFor()
      assert.equal(
        await secondTab
          .getByText('Confirmed note: Second confirmed note', { exact: false })
          .count(),
        1
      )
      await secondTab.getByRole('button', { name: 'Save confirmed note' }).click()
      await secondTab.getByText('Saved note: Second confirmed note', { exact: false }).waitFor()
      await dbAssert.assertCount('secure_notes', 1)
      await dbAssert.assertHas('secure_notes', { body: 'Second confirmed note' }, 1)
    } finally {
      releaseResponse.resolve()
      SecureNotesController.prototype.update = update
      await secondTab.close()
    }
  })

  test('a masquerading operator cannot confirm a sensitive note action', async ({
    visit,
    assert,
    db: dbAssert,
  }) => {
    const password = 'MasqueradePass123!'
    masqueradeOperatorEmails.add('operator@example.test')
    await User.create({ email: 'operator@example.test', password })
    const customer = await User.create({ email: 'customer@example.test', password })

    const page = await visit('/login')
    await page.getByLabel('Email').fill('operator@example.test')
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('heading', { name: 'Your dashboard is ready' }).waitFor()
    await page.goto('/masquerade/accounts')
    await page.getByRole('button', { name: 'Act as customer@example.test' }).click()
    const banner = page.getByRole('status').filter({ hasText: 'You are viewing as account' })
    await banner.getByText(`You are viewing as account ${customer.id}.`, { exact: false }).waitFor()
    await page.goto('/masquerade/accounts')
    const serialized = await page.locator('script[data-page="app"]').textContent()
    assert.isString(serialized)
    const props = JSON.parse(serialized!) as { props: { mode: { contextToken: string } } }
    const context = props.props.mode.contextToken
    const cookies = await page.context().cookies(origin)
    const csrf = cookies.find((cookie) => cookie.name === 'XSRF-TOKEN')
    assert.exists(csrf)

    const response = await page.request.post(`${origin}/settings/secure-note/confirm`, {
      form: { body: 'Must not save', password, _masqueradeContext: context },
      headers: {
        'x-xsrf-token': decodeURIComponent(csrf!.value),
        'referer': `${origin}/masquerade/accounts`,
      },
    })
    assert.equal(response.status(), 403)
    const payload = (await response.json()) as {
      errors: Array<{ code: string; blockedBy?: string }>
    }
    assert.equal(payload.errors[0]?.code, 'E_MASQUERADE_ACTION_BLOCKED')
    assert.equal(payload.errors[0]?.blockedBy, 'sensitive')
    await dbAssert.assertCount('secure_notes', 0)
    await dbAssert.assertCount('password_confirmations', 0)
  })
})
