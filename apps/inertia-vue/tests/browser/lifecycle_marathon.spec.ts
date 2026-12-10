import { DateTime } from 'luxon'
import { test } from '@japa/runner'
import limiter from '@adonisjs/limiter/services/main'
import User from '#models/user'
import { UserFactory } from '#database/factories/user_factory'
import { masqueradeOperatorEmails } from '#services/masquerade_operators'
import { notifyOverrides } from '#config/account_kit'
import { setupAccountDatabase } from '#tests/helpers/account_database'

const password = 'MarathonPass123!'

test.group('full account lifecycle marathon', (group) => {
  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    return async () => {
      masqueradeOperatorEmails.clear()
      await cleanup()
    }
  })

  test('registers, verifies, manages a team, enters support mode, deletes and restores the account', async ({
    browser,
    visit,
    assert,
    cleanup,
    db,
  }) => {
    const email = 'marathon-operator@example.test'
    const teammateEmail = 'marathon-teammate@example.test'
    const activationAdmin = await UserFactory.merge({
      email: 'marathon-admin@example.test',
      password,
      emailVerifiedAt: DateTime.now(),
      isSoftDeleteAdmin: true,
    }).create()
    const supportTarget = await UserFactory.merge({
      email: 'marathon-customer@example.test',
      password,
      emailVerifiedAt: DateTime.now(),
    }).create()
    masqueradeOperatorEmails.add(email)

    let verificationUrl: string | undefined
    let invitationUrl: string | undefined
    const activationProvision = notifyOverrides.accountActivationProvision
    notifyOverrides.accountActivationProvision = async (_user, url) => {
      verificationUrl = url
    }
    cleanup(() => {
      notifyOverrides.accountActivationProvision = activationProvision
    })
    const invitationProvision = notifyOverrides.invitationProvision
    notifyOverrides.invitationProvision = async (_invitation, url) => {
      invitationUrl = url
    }
    cleanup(() => {
      notifyOverrides.invitationProvision = invitationProvision
    })

    const page = await visit('/signup')
    await page.getByLabel('Full name').fill('Marathon Operator')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByLabel('Confirm password').fill(password)
    await page.getByRole('button', { name: 'Create account' }).click()
    await page.getByRole('heading', { name: 'Your dashboard is ready' }).waitFor()
    assert.isString(verificationUrl)
    await page.goto(new URL(verificationUrl!).pathname)
    await page.getByRole('heading', { name: 'Confirm your email' }).waitFor()
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByLabel('Confirm password').fill(password)
    await page.getByRole('button', { name: 'Confirm email' }).click()
    await page.getByRole('heading', { name: 'Welcome back' }).waitFor()
    const verifiedAccount = await User.findByOrFail('email', email)
    assert.isNotNull(verifiedAccount.emailVerifiedAt)

    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('heading', { name: 'Your dashboard is ready' }).waitFor()

    await page.getByRole('link', { name: 'Teams' }).click()
    await page.getByLabel('Team name').fill('Marathon Team')
    await page.getByRole('button', { name: 'Create team' }).click()
    await page.getByRole('heading', { name: 'Marathon Team' }).waitFor()
    await page.getByLabel('Email').fill(teammateEmail)
    await page.getByLabel('Role').selectOption('editor')
    await page.getByRole('button', { name: 'Send invitation' }).click()
    await page.getByText(`Invitation sent to ${teammateEmail}.`, { exact: true }).waitFor()
    assert.isString(invitationUrl)

    const teammateContext = await browser.newContext({ baseURL: process.env.APP_URL })
    cleanup(() => teammateContext.close())
    const teammatePage = await teammateContext.visit(new URL(invitationUrl!).pathname)
    await teammatePage.getByRole('heading', { name: 'Join the team' }).waitFor()
    await teammatePage.getByLabel('Full name (optional)').fill('Marathon Teammate')
    await teammatePage.getByLabel('Password', { exact: true }).fill(password)
    await teammatePage.getByLabel('Confirm password').fill(password)
    await teammatePage.getByRole('button', { name: 'Create account and join' }).click()
    await teammatePage.getByRole('heading', { name: 'Welcome back' }).waitFor()
    await teammatePage.getByLabel('Email').fill(teammateEmail)
    await teammatePage.getByLabel('Password').fill(password)
    await teammatePage.getByRole('button', { name: 'Sign in' }).click()
    await teammatePage.getByRole('heading', { name: 'Your dashboard is ready' }).waitFor()
    await teammatePage.goto('/teams')
    await teammatePage.getByRole('link', { name: 'Marathon Team' }).click()
    await teammatePage.getByText('Your role: editor.', { exact: false }).waitFor()
    await teammatePage.getByLabel('Team name').fill('Editor Renamed Team')
    await teammatePage.getByRole('button', { name: 'Rename team' }).click()
    await teammatePage.getByRole('heading', { name: 'Editor Renamed Team' }).waitFor()
    await page.reload()
    await page.getByRole('heading', { name: 'Editor Renamed Team' }).waitFor()
    await page.getByText(`${teammateEmail} (editor)`, { exact: true }).waitFor()

    await page.goto('/account/delete')
    const ownerDelete = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/account/delete' &&
        response.request().method() === 'POST'
    )
    await page.getByRole('button', { name: 'Delete my account' }).click()
    const refusedOwnerDelete = await ownerDelete
    assert.equal(refusedOwnerDelete.status(), 409)
    await db.assertHas('users', { email, deleted_at: null })

    await page.goto('/settings/secure-note')
    await page.getByLabel('New note').fill('Verified marathon note')
    await page.getByLabel('Current password').fill(password)
    await page.getByRole('button', { name: 'Confirm password' }).click()
    await page.getByRole('button', { name: 'Save confirmed note' }).click()
    await page.getByText('Saved note: Verified marathon note', { exact: false }).waitFor()

    await page.goto('/masquerade/accounts')
    const targetStart = page.getByRole('button', { name: `Act as ${supportTarget.email}` })
    await targetStart.waitFor()
    const targetForm = targetStart.locator('xpath=ancestor::form')
    await targetForm.getByLabel('Access').selectOption('view')
    await targetStart.click()
    const banner = page.getByRole('status').filter({ hasText: 'You are viewing as account' })
    await banner.getByText('Access: View only.', { exact: false }).waitFor()
    const blockedSecureNote = await page.goto('/settings/secure-note')
    assert.equal(blockedSecureNote?.status(), 403)
    assert.equal(await page.getByLabel('New note').count(), 0)
    await page.goto('/masquerade/accounts')
    await page.getByRole('button', { name: 'Stop masquerade' }).click()
    await page.getByText('Masquerade stopped.', { exact: false }).waitFor()

    await teammatePage.goto('/account/delete')
    await teammatePage.getByRole('button', { name: 'Delete my account' }).click()
    await teammatePage.getByRole('heading', { name: 'Welcome back' }).waitFor()
    await db.assertMissing('users', { email: teammateEmail, deleted_at: null })

    const adminContext = await browser.newContext({ baseURL: process.env.APP_URL })
    try {
      const adminPage = await adminContext.visit('/login')
      await adminPage.getByLabel('Email').fill(activationAdmin.email)
      await adminPage.getByLabel('Password').fill(password)
      await adminPage.getByRole('button', { name: 'Sign in' }).click()
      await adminPage.getByRole('heading', { name: 'Your dashboard is ready' }).waitFor()
      await adminPage.goto('/admin/deleted-users')
      await adminPage.getByRole('button', { name: `Restore ${teammateEmail}` }).click()
      await adminPage.getByText(`${teammateEmail} is restored.`, { exact: false }).waitFor()
    } finally {
      await adminContext.close()
    }

    await teammatePage.goto('/login')
    await teammatePage.getByLabel('Email').fill(teammateEmail)
    await teammatePage.getByLabel('Password').fill(password)
    await teammatePage.getByRole('button', { name: 'Sign in' }).click()
    await teammatePage.getByRole('heading', { name: 'Your dashboard is ready' }).waitFor()
    await db.assertHas('users', { email: teammateEmail, deleted_at: null })
  })
})
