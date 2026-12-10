import { createServer } from 'node:http'
import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import { UserFactory } from '#database/factories/user_factory'
import { setupAccountDatabase } from '#tests/helpers/account_database'

const origin = process.env.APP_URL!
const password = 'CrossOriginPass123!'

test.group('cross-origin browser writes', (group) => {
  group.each.setup(setupAccountDatabase)

  test('loopback forms and fetches obey CSRF and origin checks with the live session', async ({
    browser,
    assert,
  }) => {
    const user = await UserFactory.merge({ email: 'cross-origin@example.test', password }).create()
    const context = await browser.newContext({ baseURL: origin })
    let applicationCsrfToken = ''
    const payload = () => `<!doctype html>
      <button id="form-without-token">Submit form without CSRF</button>
      <button id="form-with-token">Submit form with CSRF</button>
      <script>
        const target = ${JSON.stringify(`${origin}/teams`)};
        const csrfToken = ${JSON.stringify(applicationCsrfToken)};
        const submitForm = (includeToken) => {
          const form = document.createElement('form');
          form.method = 'POST'; form.action = target;
          const fields = { name: includeToken ? 'CSRF form attack' : 'No-token form attack' };
          if (includeToken) fields._csrf = csrfToken;
          for (const [name, value] of Object.entries(fields)) {
            const input = document.createElement('input'); input.name = name; input.value = value; form.append(input);
          }
          document.body.append(form); form.submit();
        };
        document.querySelector('#form-without-token').addEventListener('click', () => submitForm(false));
        document.querySelector('#form-with-token').addEventListener('click', () => submitForm(true));
        window.submitFetchWithoutToken = async () => {
          const response = await fetch(target, {
            method: 'POST', mode: 'no-cors', credentials: 'include',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ name: 'No-token fetch attack' })
          });
          return { status: response.status, type: response.type };
        };
        window.submitFetchWithToken = async () => {
          const response = await fetch(target, {
            method: 'POST', mode: 'no-cors', credentials: 'include',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              'Accept': 'application/json'
            },
            body: new URLSearchParams({ _csrf: csrfToken, name: 'CSRF fetch attack' })
          });
          return { status: response.status, type: response.type };
        };
      </script>`
    const attacker = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      response.end(payload())
    })

    try {
      const countTeams = async () => {
        const rows = await db.from('teams').count('* as total')
        return rows[0].total
      }
      const page = await context.visit('/login')
      await page.getByLabel('Email').fill(user.email)
      await page.getByLabel('Password', { exact: true }).fill(password)
      await page.getByRole('button', { name: 'Sign in' }).click()
      await page.getByRole('heading', { name: 'Your dashboard is ready' }).waitFor()
      const cookies = await context.cookies(origin)
      assert.isTrue(cookies.some((cookie) => cookie.name === 'adonis-session'))

      await page.goto('/notes')
      const serialized = await page.locator('script[data-page="app"]').textContent()
      if (!serialized) throw new Error('Notes page did not contain Inertia props')
      applicationCsrfToken = JSON.parse(serialized).props.csrfToken
      assert.isString(applicationCsrfToken)

      await new Promise<void>((resolve, reject) => {
        attacker.once('error', reject)
        attacker.listen(0, '127.0.0.1', resolve)
      })
      const address = attacker.address()
      if (!address || typeof address === 'string') throw new Error('Attacker origin did not bind')
      const attackerOrigin = `http://127.0.0.1:${address.port}`

      await page.goto('/teams')
      await page.getByLabel('Team name').fill('Same-origin control')
      await page.getByRole('button', { name: 'Create team' }).click()
      await page.getByRole('heading', { name: 'Same-origin control' }).waitFor()
      assert.equal(await countTeams(), 1)

      const assertCrossOriginSessionPost = async (response: {
        request(): { allHeaders(): Promise<Record<string, string>> }
      }) => {
        const headers = await response.request().allHeaders()
        assert.equal(headers.origin, attackerOrigin)
        assert.include(headers.cookie ?? '', 'adonis-session=')
      }

      await page.goto(attackerOrigin)
      const noTokenFormResponse = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === '/teams' && response.request().method() === 'POST'
      )
      await page.getByRole('button', { name: 'Submit form without CSRF' }).click()
      const noTokenFormResult = await noTokenFormResponse
      assert.include([302, 303], noTokenFormResult.status())
      await assertCrossOriginSessionPost(noTokenFormResult)
      await page.goto(attackerOrigin)

      const noTokenFetchResponse = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === '/teams' && response.request().method() === 'POST'
      )
      const noTokenFetch = await page.evaluate(() =>
        (
          globalThis as unknown as {
            submitFetchWithoutToken: () => Promise<{ status: number; type: string }>
          }
        ).submitFetchWithoutToken()
      )
      assert.deepEqual(noTokenFetch, { status: 0, type: 'opaque' })
      const noTokenFetchResult = await noTokenFetchResponse
      assert.include([302, 303], noTokenFetchResult.status())

      const tokenFormResponse = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === '/teams' && response.request().method() === 'POST'
      )
      await page.getByRole('button', { name: 'Submit form with CSRF' }).click()
      const tokenFormResult = await tokenFormResponse
      assert.equal(tokenFormResult.status(), 403)
      assert.deepEqual(await tokenFormResult.json(), { error: 'Cross-site request rejected.' })
      await assertCrossOriginSessionPost(tokenFormResult)
      await page.goto(attackerOrigin)

      const tokenFetchResponse = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === '/teams' && response.request().method() === 'POST'
      )
      const tokenFetch = await page.evaluate(() =>
        (
          globalThis as unknown as {
            submitFetchWithToken: () => Promise<{ status: number; type: string }>
          }
        ).submitFetchWithToken()
      )
      assert.deepEqual(tokenFetch, { status: 0, type: 'opaque' })
      const tokenFetchResult = await tokenFetchResponse
      assert.equal(tokenFetchResult.status(), 403)
      // Shield accepts the valid token before Origin Guard rejects this credentialed fetch.
      assert.equal(await countTeams(), 1)
    } finally {
      await context.close()
      if (attacker.listening) {
        await new Promise<void>((resolve, reject) =>
          attacker.close((error) => (error ? reject(error) : resolve()))
        )
      }
    }
  })
})
