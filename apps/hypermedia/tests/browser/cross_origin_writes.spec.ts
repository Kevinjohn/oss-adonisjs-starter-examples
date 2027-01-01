import { createServer } from 'node:http'
import { DateTime } from 'luxon'
import { test } from '@japa/runner'
import { UserFactory } from '#database/factories/user_factory'
import { setupAccountDatabase } from '#tests/helpers/account_database'

const origin = process.env.APP_URL!
const password = 'CrossOriginPass123!'

test.group('cross-origin browser writes', (group) => {
  group.each.setup(setupAccountDatabase)

  test('a loopback sibling origin cannot submit a valid-token form or credentialed fetch', async ({
    browser,
    assert,
    db,
  }) => {
    const isTeamPost = (response: { url(): string; request(): { method(): string } }) => {
      const url = new URL(response.url())
      return (
        url.origin === origin && url.pathname === '/teams' && response.request().method() === 'POST'
      )
    }
    const appUrl = new URL(origin)
    let pageSource = '<!doctype html><h1>Cross-origin test origin</h1>'
    const secondaryServer = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      response.end(pageSource)
    })
    await new Promise<void>((resolve, reject) => {
      secondaryServer.once('error', reject)
      secondaryServer.listen(0, '127.0.0.1', resolve)
    })
    const address = secondaryServer.address()
    if (!address || typeof address === 'string') throw new Error('Loopback server did not bind')
    const secondaryOrigin = `${appUrl.protocol}//${appUrl.hostname}:${address.port}`
    const context = await browser.newContext({ baseURL: origin })
    const crossOriginRequests: Array<{ method: string; cookie: boolean }> = []
    const requestsObserved = Promise.withResolvers<void>()
    context.on('request', async (request) => {
      if (request.url() !== `${origin}/teams` || request.method() !== 'POST') return
      const headers = await request.allHeaders()
      if (headers.origin !== secondaryOrigin) return
      crossOriginRequests.push({ method: request.method(), cookie: Boolean(headers.cookie) })
      if (crossOriginRequests.length === 2) requestsObserved.resolve()
    })

    try {
      const user = await UserFactory.merge({
        email: 'cross-origin@example.test',
        password,
        emailVerifiedAt: DateTime.now(),
        unverifiedEmail: null,
      }).create()
      const page = await context.visit('/login')
      await page.getByLabel('Email').fill(user.email)
      await page.getByLabel('Password', { exact: true }).fill(password)
      await page.getByRole('button', { name: 'Sign in' }).click()
      await page.getByRole('heading', { name: 'Your account' }).waitFor()

      await page.goto('/teams')
      await page.getByLabel('Team name').fill('Same-origin control')
      await page.getByRole('button', { name: 'Create team' }).click()
      await page.getByRole('heading', { name: 'Same-origin control' }).waitFor()
      const csrf = await page.locator('input[name="_csrf"]').first().getAttribute('value')
      assert.isString(csrf)
      const initialCookies = await context.cookies(origin)
      assert.isTrue(initialCookies.some((cookie) => cookie.name === 'adonis-session'))

      pageSource = `<!doctype html>
        <form id="cross-origin-form" method="post" action="${origin}/teams">
          <input name="name" value="Cross-origin form team">
          <input name="_csrf" value="${csrf}">
          <button type="submit">Submit cross-origin form</button>
        </form>`

      await page.goto(secondaryOrigin)
      const formResponsePromise = page.waitForResponse(isTeamPost)
      await page.getByRole('button', { name: 'Submit cross-origin form' }).click()
      const formResponse = await formResponsePromise
      assert.equal(formResponse.status(), 403)
      assert.deepEqual(await formResponse.json(), {
        errors: [{ code: 'E_ORIGIN_GUARD_REJECTED', message: 'Cross-site request rejected.' }],
      })

      await page.goto(secondaryOrigin)
      const fetchResponsePromise = page.waitForResponse(isTeamPost)
      const fetchResult = await page.evaluate(async (targetOrigin: string) => {
        try {
          const response = await fetch(`${targetOrigin}/teams`, {
            method: 'POST',
            mode: 'no-cors',
            credentials: 'include',
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ name: 'Cross-origin fetch team' }),
          })
          return { status: response.status, type: response.type }
        } catch (error) {
          return { error: error instanceof Error ? error.name : 'UnknownError' }
        }
      }, origin)
      assert.deepEqual(fetchResult, { status: 0, type: 'opaque' })
      const fetchResponse = await fetchResponsePromise
      assert.equal(fetchResponse.status(), 302)
      await requestsObserved.promise
      assert.deepEqual(crossOriginRequests, [
        { method: 'POST', cookie: true },
        { method: 'POST', cookie: true },
      ])
      await db.assertCount('teams', 1)
      await db.assertHas('teams', { name: 'Same-origin control' })
    } finally {
      await context.close()
      await new Promise<void>((resolve, reject) => {
        secondaryServer.close((error) => (error ? reject(error) : resolve()))
      })
    }
  })
})
