import { DateTime } from 'luxon'
import { test } from '@japa/runner'
import limiter from '@adonisjs/limiter/services/main'
import User from '#models/user'
import { UserFactory } from '#database/factories/user_factory'
import { accountKitNotifications } from '#services/account_kit_notifications'
import { masqueradeOperatorEmails } from '#services/masquerade_operators'
import { setupAccountDatabase } from '#tests/helpers/account_database'

const password = 'MarathonPass123!'

test.group('full account lifecycle marathon', (group) => {
  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    accountKitNotifications.clear()
    masqueradeOperatorEmails.clear()
    return async () => {
      masqueradeOperatorEmails.clear()
      await cleanup()
    }
  })

  test('registers, verifies, manages team access, confirms a note, uses support mode, and restores a deleted teammate', async ({
    browser,
    visit,
    assert,
    db,
  }) => {
    const email = 'marathon-owner@example.test'
    const teammateEmail = 'marathon-editor@example.test'
    const supportEmail = 'marathon-customer@example.test'
    const admin = await UserFactory.merge({
      email: 'marathon-admin@example.test',
      password,
      emailVerifiedAt: DateTime.now(),
      isSoftDeleteAdmin: true,
    }).create()
    const supportTarget = await UserFactory.merge({
      email: supportEmail,
      password,
      emailVerifiedAt: DateTime.now(),
      unverifiedEmail: null,
    }).create()
    masqueradeOperatorEmails.add(email)

    const page = await visit('/signup')
    await page.getByLabel('Full name').fill('Marathon Owner')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByLabel('Confirm password').fill(password)
    await page.getByRole('button', { name: 'Create account' }).click()
    await page.getByRole('heading', { name: 'Your account' }).waitFor()
    let account = await User.findByOrFail('email', email)
    assert.isNull(account.emailVerifiedAt)

    const verificationToken = accountKitNotifications.tokenFor('accountActivationProvision', email)
    await page.goto(`/verify-email/${encodeURIComponent(verificationToken)}`)
    await page.getByRole('heading', { name: 'Confirm your email' }).waitFor()
    await page.getByLabel('Choose a password').fill(password)
    await page.getByLabel('Confirm password').fill(password)
    await page.getByRole('button', { name: 'Confirm email' }).click()
    await page.getByRole('heading', { name: 'Sign in' }).waitFor()
    account = await User.findByOrFail('email', email)
    assert.isNotNull(account.emailVerifiedAt)

    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('heading', { name: 'Your account' }).waitFor()

    await page.goto('/teams')
    await page.getByLabel('Team name').fill('Marathon Team')
    await page.getByRole('button', { name: 'Create team' }).click()
    await page.getByRole('heading', { name: 'Marathon Team' }).waitFor()
    const teamId = Number(new URL(page.url()).pathname.split('/').at(-1))
    await page.getByLabel('Email').fill(teammateEmail)
    await page.getByLabel('Role').selectOption('editor')
    await page.getByRole('button', { name: 'Send invitation' }).click()
    await page.getByText(`Invitation sent to ${teammateEmail}.`, { exact: true }).waitFor()
    const invitationToken = accountKitNotifications.tokenFor('invitationProvision', teammateEmail)

    const teammateContext = await browser.newContext({ baseURL: process.env.APP_URL })
    try {
      const teammatePage = await teammateContext.visit(
        `/invitation/${encodeURIComponent(invitationToken)}`
      )
      await teammatePage.getByRole('heading', { name: 'Join the team' }).waitFor()
      await teammatePage.getByLabel('Full name (optional)').fill('Marathon Editor')
      await teammatePage.getByLabel('Password', { exact: true }).fill(password)
      await teammatePage.getByLabel('Confirm password').fill(password)
      await teammatePage.getByRole('button', { name: 'Create account and join' }).click()
      await teammatePage.getByRole('heading', { name: 'Sign in' }).waitFor()
      await teammatePage.getByLabel('Email').fill(teammateEmail)
      await teammatePage.getByLabel('Password').fill(password)
      await teammatePage.getByRole('button', { name: 'Sign in' }).click()
      await teammatePage.getByRole('heading', { name: 'Your account' }).waitFor()
      await teammatePage.goto(`/teams/${teamId}`)
      await teammatePage.getByText('Your role: editor.', { exact: true }).waitFor()
      await teammatePage.getByLabel('Team name').fill('Editor Renamed Team')
      await teammatePage.getByRole('button', { name: 'Rename team' }).click()
      await teammatePage.getByRole('heading', { name: 'Editor Renamed Team' }).waitFor()

      await page.goto('/settings/secure-note')
      await page.getByLabel('New note').fill('Verified marathon note')
      await page.getByLabel('Current password').fill(password)
      await page.getByRole('button', { name: 'Confirm password' }).click()
      await page.getByRole('button', { name: 'Save confirmed note' }).click()
      await page.getByText('Saved note: Verified marathon note', { exact: true }).waitFor()
      await db.assertHas('secure_notes', { body: 'Verified marathon note' }, 1)

      await page.goto('/masquerade/accounts')
      const supportStart = page.getByRole('button', { name: `Act as ${supportTarget.email}` })
      await supportStart.waitFor()
      await supportStart.locator('xpath=ancestor::form').getByLabel('Access').selectOption('view')
      await supportStart.click()
      await page.getByText(`Signed in as ${supportEmail}.`, { exact: false }).waitFor()
      const banner = page.getByRole('status').filter({ hasText: 'You are viewing as account' })
      await banner.getByText('Access: View only.', { exact: false }).waitFor()
      const blockedSensitivePage = await page.goto('/settings/secure-note')
      assert.equal(blockedSensitivePage?.status(), 403)
      assert.notInclude(
        await page.locator('body').innerText(),
        'Saved note: Verified marathon note'
      )
      await page.goto('/masquerade/accounts')
      await page.getByRole('button', { name: 'Stop masquerade' }).click()
      await page.getByRole('status').filter({ hasText: 'Masquerade stopped.' }).waitFor()
      await page.goto('/dashboard')
      await page.getByText(`Signed in as ${email}.`, { exact: false }).waitFor()

      await teammatePage.goto('/account/delete')
      await teammatePage.getByRole('button', { name: 'Delete my account' }).click()
      await teammatePage.getByRole('heading', { name: 'Sign in' }).waitFor()
      assert.isNull(await User.findBy('email', teammateEmail))
      assert.isNotNull(await User.onlyTrashed().where('email', teammateEmail).first())

      const adminContext = await browser.newContext({ baseURL: process.env.APP_URL })
      try {
        const adminPage = await adminContext.visit('/login')
        await adminPage.getByLabel('Email').fill(admin.email)
        await adminPage.getByLabel('Password').fill(password)
        await adminPage.getByRole('button', { name: 'Sign in' }).click()
        await adminPage.getByRole('heading', { name: 'Your account' }).waitFor()
        await adminPage.goto('/admin/deleted-users')
        await adminPage.getByRole('button', { name: `Restore ${teammateEmail}` }).click()
        await adminPage.getByText(`${teammateEmail} is restored.`, { exact: true }).waitFor()
      } finally {
        await adminContext.close()
      }

      await teammatePage.getByLabel('Email').fill(teammateEmail)
      await teammatePage.getByLabel('Password').fill(password)
      await teammatePage.getByRole('button', { name: 'Sign in' }).click()
      await teammatePage.getByRole('heading', { name: 'Your account' }).waitFor()
      assert.isNotNull(await User.findBy('email', teammateEmail))
      const restoredOwner = await User.findByOrFail('email', email)
      assert.equal(restoredOwner.email, email)
    } finally {
      await teammateContext.close()
    }
  })
})
