import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import limiter from '@adonisjs/limiter/services/main'
import User from '#models/user'
import { UserFactory } from '#database/factories/user_factory'
import { setupAccountDatabase } from '#tests/helpers/account_database'

const origin = process.env.APP_URL!

test.group('browser security torture journeys', (group) => {
  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    return cleanup
  })

  test('a password change revokes both live tabs in a separate browser context', async ({
    browser,
    assert,
  }) => {
    const user = await UserFactory.merge({
      email: 'sessions@example.test',
      password: 'OldTorturePass123!',
      emailVerifiedAt: DateTime.now(),
      unverifiedEmail: null,
    }).create()
    const browsingContext = await browser.newContext({ baseURL: origin })
    const changingContext = await browser.newContext({ baseURL: origin })
    const clientErrors: string[] = []
    try {
      const firstTab = await browsingContext.visit('/login')
      firstTab.on('pageerror', (error) => clientErrors.push(error.message))
      await firstTab.getByLabel('Email').fill(user.email)
      await firstTab.getByLabel('Password').fill('OldTorturePass123!')
      await firstTab.getByRole('button', { name: 'Sign in' }).click()
      await firstTab.waitForURL('**/dashboard')

      const staleWriteTab = await browsingContext.newPage()
      staleWriteTab.on('pageerror', (error) => clientErrors.push(error.message))
      await staleWriteTab.goto(`${origin}/settings/profile`)
      await staleWriteTab.getByLabel('Full name').fill('Must not be saved')
      await staleWriteTab.getByLabel('Current password').fill('OldTorturePass123!')

      const changer = await changingContext.visit('/login')
      changer.on('pageerror', (error) => clientErrors.push(error.message))
      await changer.getByLabel('Email').fill(user.email)
      await changer.getByLabel('Password').fill('OldTorturePass123!')
      await changer.getByRole('button', { name: 'Sign in' }).click()
      await changer.waitForURL('**/dashboard')
      await changer.goto('/settings/password')
      await changer.getByLabel('Current password').fill('OldTorturePass123!')
      await changer.getByLabel('New password', { exact: true }).fill('NewTorturePass123!')
      await changer.getByLabel('Confirm new password').fill('NewTorturePass123!')
      await changer.getByRole('button', { name: 'Change password' }).click()
      await changer
        .getByText('Password changed. Other sessions have been signed out.', { exact: false })
        .waitFor()

      const writeResponse = staleWriteTab.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/settings/profile'
      )
      await staleWriteTab.getByRole('button', { name: 'Save profile' }).click()
      const rejectedWrite = await writeResponse
      assert.equal(rejectedWrite.status(), 302)
      await staleWriteTab.getByRole('heading', { name: 'Sign in' }).waitFor()
      const unchangedUser = await User.findByOrFail('id', user.id)
      assert.equal(unchangedUser.fullName, null)

      const navigation = await firstTab.goto('/account')
      assert.equal(new URL(firstTab.url()).pathname, '/login')
      assert.equal(navigation?.status(), 200)
      assert.notInclude(await firstTab.locator('body').innerText(), 'Protected account page')
      assert.equal(
        await User.verifyCredentials(user.email, 'NewTorturePass123!').then(Boolean),
        true
      )
      assert.deepEqual(clientErrors, [])
    } finally {
      await changingContext.close()
      await browsingContext.close()
    }
  })
})
