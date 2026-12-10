import { test } from '@japa/runner'
import limiter from '@adonisjs/limiter/services/main'
import User from '#models/user'
import { UserFactory } from '#database/factories/user_factory'
import { setupAccountDatabase } from '#tests/helpers/account_database'

const origin = process.env.APP_URL!
const oldPassword = 'StaleSessionPass123!'
const newPassword = 'RenewedSessionPass123!'

test.group('stale browser tabs after password change', (group) => {
  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    return cleanup
  })

  test('old tabs fail closed on protected reads and an Inertia profile write', async ({
    browser,
    assert,
  }) => {
    const email = 'stale-tabs@example.test'
    const user = await UserFactory.merge({ email, password: oldPassword }).create()
    const oldContext = await browser.newContext({ baseURL: origin })
    const currentContext = await browser.newContext({ baseURL: origin })
    const bothRequests = Promise.withResolvers<void>()

    try {
      const firstOldTab = await oldContext.visit('/login')
      await firstOldTab.getByLabel('Email').fill(email)
      await firstOldTab.getByLabel('Password', { exact: true }).fill(oldPassword)
      await firstOldTab.getByRole('button', { name: 'Sign in' }).click()
      await firstOldTab.getByRole('heading', { name: 'Your dashboard is ready' }).waitFor()

      const secondOldTab = await oldContext.newPage()
      await secondOldTab.goto(`${origin}/settings/profile`)
      await secondOldTab.getByLabel('Full name (optional)').waitFor()

      const currentTab = await currentContext.visit('/login')
      await currentTab.getByLabel('Email').fill(email)
      await currentTab.getByLabel('Password', { exact: true }).fill(oldPassword)
      await currentTab.getByRole('button', { name: 'Sign in' }).click()
      await currentTab.getByRole('heading', { name: 'Your dashboard is ready' }).waitFor()
      await currentTab.goto('/settings/password')
      await currentTab.getByLabel('Current password').fill(oldPassword)
      await currentTab.getByLabel('New password', { exact: true }).fill(newPassword)
      await currentTab.getByLabel('Confirm new password').fill(newPassword)
      await currentTab.getByRole('button', { name: 'Change password' }).click()
      await currentTab
        .getByText('Password changed. Other devices have been signed out.', { exact: false })
        .waitFor()

      await secondOldTab.getByLabel('Full name (optional)').fill('Must not be saved')
      await secondOldTab.getByLabel('Current password').fill(oldPassword)
      const staleCookies: (string | undefined)[] = []
      const hold: Parameters<typeof firstOldTab.route>[1] = async (route) => {
        const headers = await route.request().allHeaders()
        staleCookies.push(headers.cookie)
        if (staleCookies.length === 2) bothRequests.resolve()
        await bothRequests.promise
        await route.continue()
      }
      // Capture both requests before a rejection can clear the shared browser cookie.
      await firstOldTab.route('**/dashboard', hold, { times: 1 })
      await secondOldTab.route('**/settings/profile', hold, { times: 1 })
      const [staleRead] = await Promise.all([
        firstOldTab.goto('/dashboard'),
        secondOldTab.getByRole('button', { name: 'Save profile' }).click(),
      ])
      assert.include(staleCookies[0] ?? '', 'adonis-session=')
      assert.deepEqual(staleCookies, [staleCookies[0], staleCookies[0]])
      assert.equal(staleRead?.status(), 200)
      await firstOldTab.getByRole('heading', { name: 'Welcome back' }).waitFor()
      assert.equal(await firstOldTab.getByText(email, { exact: false }).count(), 0)

      await secondOldTab.getByRole('heading', { name: 'Welcome back' }).waitFor()
      assert.equal(await secondOldTab.getByText(email, { exact: false }).count(), 0)
      const staleAccount = await User.findOrFail(user.id)
      assert.isNull(staleAccount.fullName)

      await currentTab.goto('/settings/profile')
      await currentTab.getByText(email, { exact: false }).waitFor()
      const renewedAccount = await User.findOrFail(user.id)
      assert.isNull(renewedAccount.fullName)
    } finally {
      bothRequests.resolve()
      await oldContext.close()
      await currentContext.close()
    }
  })
})
