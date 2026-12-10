import { createServer } from 'node:http'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import User from '#models/user'
import { UserFactory } from '#database/factories/user_factory'
import { setupAccountDatabase } from '#tests/helpers/account_database'

const appOrigin = process.env.APP_URL!
const password = 'OriginGuardPass123!'

test.group('cross-origin browser writes', (group) => {
  group.each.setup(setupAccountDatabase)

  test('a different loopback origin cannot write with the real session and CSRF token', async ({
    browser,
    assert,
  }) => {
    const user = await UserFactory.merge({
      fullName: 'Original Name',
      email: 'origin-browser@example.test',
      password,
      emailVerifiedAt: DateTime.now(),
    }).create()
    const context = await browser.newContext({ baseURL: appOrigin })
    const page = await context.visit('/login')
    await page.getByLabel('Email').fill(user.email)
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('heading', { name: 'Your dashboard is ready' }).waitFor()
    await page.goto('/notes')
    const serializedPage = await page.locator('script[data-page="app"]').textContent()
    assert.isString(serializedPage)
    const { props } = JSON.parse(serializedPage!) as { props: { csrfToken: string } }
    // Reuse the same-origin page's plain token so Origin Guard is tested after Shield passes.
    const csrfToken = props.csrfToken

    const attacker = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      response.end(`<!doctype html>
        <script>
          const target = ${JSON.stringify(appOrigin + '/settings/profile')};
          const token = ${JSON.stringify(csrfToken)};
          window.submitCrossOriginForm = (includeToken) => {
            const form = document.createElement('form');
            form.method = 'POST'; form.action = target;
            const fields = { fullName: 'Form Attack', currentPassword: ${JSON.stringify(password)} };
            if (includeToken) Object.assign(fields, { _csrf: token });
            for (const [name, value] of Object.entries(fields)) {
              const input = document.createElement('input'); input.name = name; input.value = value; form.append(input);
            }
            document.body.append(form); form.submit();
          };
          window.submitCrossOriginFetch = async () => {
            const response = await fetch(target, {
              method: 'POST', mode: 'no-cors', credentials: 'include',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({ _csrf: token, fullName: 'Fetch Attack', currentPassword: ${JSON.stringify(password)} })
            });
            return { type: response.type, status: response.status };
          };
        </script>`)
    })
    await new Promise<void>((resolve, reject) => {
      attacker.once('error', reject)
      attacker.listen(0, '127.0.0.1', resolve)
    })

    try {
      const address = attacker.address()
      assert.isNotNull(address)
      assert.isObject(address)
      if (!address || typeof address === 'string') throw new Error('Attacker origin did not bind')
      const attackerOrigin = `http://127.0.0.1:${address.port}`
      await page.goto(attackerOrigin)

      const formResponse = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === '/settings/profile' &&
          response.request().method() === 'POST'
      )
      await page.evaluate(() =>
        (
          globalThis as unknown as {
            submitCrossOriginForm: (includeToken: boolean) => void
          }
        ).submitCrossOriginForm(false)
      )
      const csrfRejectedForm = await formResponse
      assert.equal(csrfRejectedForm.status(), 302)

      const validFormPage = await context.newPage()
      await validFormPage.goto(attackerOrigin)
      const originRejectedForm = validFormPage.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === '/settings/profile' &&
          response.request().method() === 'POST'
      )
      await validFormPage.evaluate(() =>
        (
          globalThis as unknown as {
            submitCrossOriginForm: (includeToken: boolean) => void
          }
        ).submitCrossOriginForm(true)
      )
      const refusedForm = await originRejectedForm
      assert.equal(refusedForm.status(), 403)

      const fetchPage = await context.newPage()
      await fetchPage.goto(attackerOrigin)
      const fetchResponse = fetchPage.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === '/settings/profile' &&
          response.request().method() === 'POST'
      )
      const fetchResult = await fetchPage.evaluate(() =>
        (
          globalThis as unknown as {
            submitCrossOriginFetch: () => Promise<{
              type: string
              status: number
            }>
          }
        ).submitCrossOriginFetch()
      )
      const refusedFetch = await fetchResponse
      assert.equal(refusedFetch.status(), 403)
      assert.deepEqual(fetchResult, { type: 'opaque', status: 0 })
      const unchanged = await User.findOrFail(user.id)
      assert.equal(unchanged.fullName, 'Original Name')
    } finally {
      await new Promise<void>((resolve, reject) =>
        attacker.close((error) => (error ? reject(error) : resolve()))
      )
      await context.close()
    }
  })
})
