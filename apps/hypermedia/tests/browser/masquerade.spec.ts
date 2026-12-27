import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import app from '@adonisjs/core/services/app'
import { test } from '@japa/runner'
import limiter from '@adonisjs/limiter/services/main'
import database from '@adonisjs/lucid/services/db'
import { TransactionManager } from '@kevinjohn/adonisjs-account-kit/transaction'
import accessControl from '#config/access_control'
import { TeamFactory } from '#database/factories/team_factory'
import { UserFactory } from '#database/factories/user_factory'
import User from '#models/user'
import { masqueradeOperatorEmails } from '#config/operators'
import { setupAccountDatabase } from '#tests/helpers/account_database'

const password = 'MasqueradePass123!'
const modeChanged =
  'This page was out of date because masquerade started or ended, so your change was not saved. Reopen the page to try again.'

test.group('masquerade in the browser', (group) => {
  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    return async () => {
      masqueradeOperatorEmails.clear()
      await cleanup()
    }
  })

  test('a form rendered before masquerade starts in another tab is refused and explained', async ({
    visit,
    assert,
    db,
  }) => {
    masqueradeOperatorEmails.add('operator@example.test')
    const operator = await UserFactory.merge({ email: 'operator@example.test', password }).create()
    const customer = await UserFactory.merge({ email: 'customer@example.test', password }).create()
    const team = await new TransactionManager(database).run(async (trx) => {
      const created = await TeamFactory.client(trx).merge({ name: 'Rockets' }).create()
      await accessControl.memberships.createFirstMember({
        scopeId: created.id,
        userId: operator.id,
        trx,
      })
      await accessControl.memberships.grant({
        scopeId: created.id,
        userId: customer.id,
        role: 'editor',
        trx,
      })
      return created
    })

    const page = await visit('/login')
    await page.getByLabel('Email').fill('operator@example.test')
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('heading', { name: 'Your account' }).waitFor()
    await page.goto(`/teams/${team.id}`)
    await page.getByLabel('Team name').fill('Stale rename')

    const otherTab = await page.context().newPage()
    await otherTab.goto('/masquerade/accounts')
    await otherTab.getByLabel('Access').selectOption('edit')
    await otherTab.getByRole('button', { name: 'Act as customer@example.test' }).click()
    await otherTab
      .getByRole('region', { name: 'Masquerade mode active' })
      .getByText('Can edit', { exact: false })
      .waitFor()

    await page.setViewportSize({ width: 375, height: 667 })
    await page.getByRole('button', { name: 'Rename team' }).click()
    const recoveryAlert = page.getByText(modeChanged)
    await recoveryAlert.waitFor()
    const mobileBar = page.getByRole('region', { name: 'Masquerade mode active' })
    await mobileBar.waitFor()
    const alertBox = await recoveryAlert.boundingBox()
    const mobileBarBox = await mobileBar.boundingBox()
    assert.isNotNull(alertBox)
    assert.isNotNull(mobileBarBox)
    assert.isBelow(alertBox!.y + alertBox!.height, mobileBarBox!.y)
    assert.equal(new URL(page.url()).pathname, '/dashboard')
    await db.assertHas('teams', { id: team.id, name: 'Rockets' })

    // The reopened page carries the current context, so a deliberate resubmission succeeds.
    await page.goto(`/teams/${team.id}`)
    await page.getByLabel('Team name').fill('Comets')
    await page.getByRole('button', { name: 'Rename team' }).click()
    await page.getByRole('heading', { name: 'Comets' }).waitFor()
    await db.assertHas('teams', { id: team.id, name: 'Comets' })
  })

  test('an operator starts, sees the bar on desktop and mobile viewports, and stops', async ({
    visit,
    assert,
  }) => {
    masqueradeOperatorEmails.add('operator@example.test')
    await User.create({ email: 'operator@example.test', password })
    await User.create({ email: 'customer@example.test', password })

    const page = await visit('/login')
    await page.getByLabel('Email').fill('operator@example.test')
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('heading', { name: 'Your account' }).waitFor()

    await page.goto('/masquerade/accounts')
    await page.getByRole('button', { name: 'Act as customer@example.test' }).click()
    await page.getByText('Signed in as customer@example.test.', { exact: false }).waitFor()
    const bar = page.getByRole('region', { name: 'Masquerade mode active' })
    await bar.getByText('customer@example.test', { exact: false }).waitFor()
    await bar.getByText('View only', { exact: false }).waitFor()

    // Verify 320px, 375px, 641px and 675px layouts on raw operator page for both Account #2 and
    // Account #123 in both Exit and no-stop states without target or route-badge overflow.
    await page.goto('/masquerade/accounts')
    const rawBar = page.getByRole('region', { name: 'Masquerade mode active' })
    await rawBar.waitFor()
    for (const width of [320, 375, 641, 675]) {
      await page.setViewportSize({ width, height: 667 })
      for (const sampleLabel of ['Account #2', 'Account #123']) {
        for (const hasStop of [true, false]) {
          const metrics = await rawBar.evaluate(
            (aside, { label, showStop }) => {
              const target = aside.querySelector('.mb-target')!
              const prevTarget = target.textContent ?? ''
              const prevStop = aside.getAttribute('data-stop-url') ?? ''
              const form = aside.querySelector('.mb-form')!
              const prevAction = form.getAttribute('action') ?? ''
              target.textContent = label
              if (!showStop) {
                aside.setAttribute('data-stop-url', '')
                form.setAttribute('action', '')
              }
              const msg = aside.querySelector('.mb-message')!
              const routeBadge = aside.querySelector('.mb-route-badge')!
              const rightEl = aside.querySelector(showStop ? '.mb-exit' : '.mb-no-stop')!
              const result = {
                msgScroll: msg.scrollWidth,
                msgClient: msg.clientWidth,
                routeScroll: routeBadge.scrollWidth,
                routeClient: routeBadge.clientWidth,
                rightEnd: rightEl.getBoundingClientRect().right,
              }
              target.textContent = prevTarget
              aside.setAttribute('data-stop-url', prevStop)
              form.setAttribute('action', prevAction)
              return result
            },
            { label: sampleLabel, showStop: hasStop }
          )
          assert.isAtMost(
            metrics.msgScroll,
            metrics.msgClient + 1,
            `default ${width}px ${sampleLabel} stop=${hasStop}`
          )
          assert.isAtMost(
            metrics.routeScroll,
            metrics.routeClient + 1,
            `default route badge ${width}px ${sampleLabel} stop=${hasStop}`
          )
          assert.isAtMost(
            metrics.rightEnd,
            width,
            `default right edge ${width}px ${sampleLabel} stop=${hasStop}`
          )
        }
      }
    }

    await page.setViewportSize({ width: 320, height: 568 })
    const rawExitBtn = rawBar.getByRole('button', { name: 'Exit', exact: true })
    let interceptedOnce = false
    await page.route('**/masquerade/stop', async (route) => {
      if (!interceptedOnce) {
        interceptedOnce = true
        await route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({ errors: [{ code: 'E_MASQUERADE_CONTEXT_CHANGED' }] }),
        })
        return
      }
      await route.continue()
    })
    await rawExitBtn.click()
    const feedbackEl = rawBar.locator('[data-masquerade-feedback]')
    await feedbackEl.waitFor()
    assert.include(await feedbackEl.textContent(), 'context changed')
    const after409ExitBox = await rawExitBtn.boundingBox()
    assert.isNotNull(after409ExitBox)
    assert.isAtMost(after409ExitBox!.x + after409ExitBox!.width, 320)
    const isFeedbackTruncated = await feedbackEl.evaluate(
      (el) => el.scrollWidth > el.clientWidth + 1
    )
    assert.isFalse(isFeedbackTruncated)

    // Real unintercepted click exits masquerade and restores the operator.
    await rawExitBtn.click()
    await page.waitForURL('**/masquerade/accounts')
    await page.getByRole('button', { name: 'Act as customer@example.test' }).waitFor()
    await page.goto('/dashboard')
    await page.getByText('Signed in as operator@example.test.', { exact: false }).waitFor()
    await page
      .getByRole('region', { name: 'Masquerade mode active' })
      .waitFor({ state: 'detached' })
  })

  test('the custom ShadCN bar loaded via MASQUERADE_BAR_SOURCE handles countdown, desktop and mobile layouts, 409 recovery, dark mode and exit', async ({
    visit,
    assert,
  }) => {
    await User.create({ email: 'operator@example.test', password })
    const longName = `${'A'.repeat(240)} Longname!`
    assert.equal(longName.length, 250)
    await User.create({ email: 'long@example.test', fullName: longName, password })

    // Boot a real Hypermedia server with MASQUERADE_BAR_SOURCE=resources/masquerade-bar so the
    // real config, provider validation, BarSourceLoader and middleware injection are exercised.
    const freePort = await new Promise<number>((resolve, reject) => {
      const probe = createServer()
      probe.once('error', reject)
      probe.listen(0, '127.0.0.1', () => {
        const address = probe.address()
        const port = typeof address === 'object' && address ? address.port : 0
        probe.close(() => resolve(port))
      })
    })
    const customOrigin = `http://127.0.0.1:${freePort}`
    const server = spawn(process.execPath, ['--import=@poppinss/ts-exec', 'bin/server.ts'], {
      cwd: app.makePath(),
      env: {
        ...process.env,
        NODE_ENV: 'test',
        HOST: '127.0.0.1',
        PORT: String(freePort),
        APP_URL: customOrigin,
        MASQUERADE_BAR_SOURCE: 'resources/masquerade-bar',
        MASQUERADE_OPERATOR_EMAILS: 'operator@example.test',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let serverLogs = ''
    server.stdout.on('data', (chunk) => {
      serverLogs += String(chunk)
    })
    server.stderr.on('data', (chunk) => {
      serverLogs += String(chunk)
    })

    try {
      const deadline = Date.now() + 20_000
      let ready = false
      while (Date.now() < deadline) {
        if (server.exitCode !== null) {
          throw new Error(`Custom-bar server exited early (${server.exitCode}):\n${serverLogs}`)
        }
        try {
          const res = await fetch(`${customOrigin}/login`)
          if (res.ok) {
            ready = true
            break
          }
        } catch {
          // Retry until listening
        }
        await new Promise((resolve) => setTimeout(resolve, 150))
      }
      assert.isTrue(ready, `Custom-bar server did not start in time:\n${serverLogs}`)

      const page = await visit(`${customOrigin}/login`)
      await page.getByLabel('Email').fill('operator@example.test')
      await page.getByLabel('Password').fill(password)
      await page.getByRole('button', { name: 'Sign in' }).click()
      await page.getByRole('heading', { name: 'Your account' }).waitFor()

      await page.goto(`${customOrigin}/masquerade/accounts`)
      await page.getByLabel('Access').selectOption('edit')
      await page.getByRole('button', { name: 'Act as long@example.test' }).click()
      await page.getByText('Signed in as long@example.test.', { exact: false }).waitFor()

      const dock = page.getByRole('region', { name: 'Custom masquerade bar' })
      await dock.waitFor()
      const timerText = await dock.locator('[data-masquerade-countdown]').textContent()
      assert.match(timerText ?? '', /^\d+:\d{2}$/)

      // Dark-mode edit badge inherits accessible light-rose colour via app CSS variables.
      await page.evaluate(() => {
        const browser = globalThis as unknown as {
          document: { documentElement: { setAttribute: (name: string, value: string) => void } }
        }
        browser.document.documentElement.setAttribute('data-theme', 'dark')
      })
      const editColor = await dock
        .locator('.masquerade-dock__badge[data-access="edit"]')
        .evaluate((el) => {
          const browser = globalThis as unknown as {
            getComputedStyle: (node: unknown) => { color: string }
          }
          return browser.getComputedStyle(el).color
        })
      assert.equal(editColor, 'rgb(253, 164, 175)')

      // At 320x568 with a 250-char name, the Exit button remains inside the visible viewport.
      await page.setViewportSize({ width: 320, height: 568 })
      const exitBtn = dock.getByRole('button', { name: 'Exit', exact: true })
      const exitBox = await exitBtn.boundingBox()
      assert.isNotNull(exitBox)
      assert.isAtMost(exitBox!.x + exitBox!.width, 320)
      assert.isAtMost(exitBox!.y + exitBox!.height, 568)

      // Verify desktop operator badge renders with a space ("Operator page") and mobile layouts
      // at 320px/375px preserve Account #2 and Account #123 in both Exit and no-stop states.
      await page.setViewportSize({ width: 1280, height: 720 })
      await page.goto(`${customOrigin}/masquerade/accounts`)
      const rawDock = page.getByRole('region', { name: 'Custom masquerade bar' })
      await rawDock.waitFor()
      const desktopBadgeText = await rawDock.locator('.masquerade-dock__badge--route').innerText()
      assert.equal(desktopBadgeText.trim(), 'Operator page')

      for (const width of [320, 375, 641, 675]) {
        await page.setViewportSize({ width, height: 568 })
        for (const sampleLabel of ['Account #2', 'Account #123']) {
          for (const hasStop of [true, false]) {
            const metrics = await rawDock.evaluate(
              (aside, { label, showStop }) => {
                const target = aside.querySelector('.masquerade-dock__target')!
                const prevTarget = target.textContent ?? ''
                const prevStop = aside.getAttribute('data-stop-url') ?? ''
                const form = aside.querySelector('.masquerade-dock__form')!
                const prevAction = form.getAttribute('action') ?? ''
                target.textContent = label
                if (!showStop) {
                  aside.setAttribute('data-stop-url', '')
                  form.setAttribute('action', '')
                }
                const idEl = aside.querySelector('.masquerade-dock__identity')!
                const routeEl = aside.querySelector('.masquerade-dock__badge--route')!
                const rightEl = aside.querySelector(
                  showStop ? '.masquerade-dock__exit' : '.masquerade-dock__no-stop'
                )!
                const result = {
                  idScroll: idEl.scrollWidth,
                  idClient: idEl.clientWidth,
                  routeScroll: routeEl.scrollWidth,
                  routeClient: routeEl.clientWidth,
                  rightEnd: rightEl.getBoundingClientRect().right,
                }
                target.textContent = prevTarget
                aside.setAttribute('data-stop-url', prevStop)
                form.setAttribute('action', prevAction)
                return result
              },
              { label: sampleLabel, showStop: hasStop }
            )
            assert.isAtMost(
              metrics.idScroll,
              metrics.idClient + 1,
              `custom ${width}px ${sampleLabel} stop=${hasStop}`
            )
            assert.isAtMost(
              metrics.routeScroll,
              metrics.routeClient + 1,
              `custom route badge ${width}px ${sampleLabel} stop=${hasStop}`
            )
            assert.isAtMost(
              metrics.rightEnd,
              width,
              `custom right edge ${width}px ${sampleLabel} stop=${hasStop}`
            )
          }
        }
      }

      // 409 response surfaces recovery guidance without leaving the page (503 is covered in the
      // functional suite so browser E2E diagnostics stay free of synthetic 5xx errors).
      await page.setViewportSize({ width: 320, height: 568 })
      const rawExitBtn = rawDock.getByRole('button', { name: 'Exit', exact: true })
      let intercepted409 = false
      await page.route('**/masquerade/stop', async (route) => {
        if (!intercepted409) {
          intercepted409 = true
          await route.fulfill({ status: 409, contentType: 'application/json', body: '{}' })
          return
        }
        await route.continue()
      })

      await rawExitBtn.click()
      await rawDock.getByText('Session changed — reload to refresh.', { exact: true }).waitFor()

      // Unintercepted click exits masquerade via the live endpoint.
      await rawExitBtn.click()
      await page.waitForURL('**/masquerade/accounts')
      await page.getByRole('button', { name: 'Act as long@example.test' }).waitFor()
    } finally {
      if (server.exitCode === null) {
        server.kill('SIGTERM')
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            server.kill('SIGKILL')
            resolve()
          }, 3000)
          server.once('exit', () => {
            clearTimeout(timer)
            resolve()
          })
        })
      }
    }
  })

  test('an expired persisted mode hides acting-as controls and recovers through a fresh start', async ({
    visit,
    assert,
    db,
  }) => {
    masqueradeOperatorEmails.add('operator@example.test')
    await User.create({ email: 'operator@example.test', password })
    await User.create({ email: 'customer@example.test', password })
    await User.createMany(
      Array.from({ length: 55 }, (_, index) => ({ email: `zz${index}@example.test`, password }))
    )
    const page = await visit('/login')
    await page.getByLabel('Email').fill('operator@example.test')
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('heading', { name: 'Your account' }).waitFor()
    await page.goto('/masquerade/accounts')
    await page.getByRole('button', { name: 'Act as customer@example.test' }).waitFor()
    assert.equal(await page.getByRole('button', { name: /^Act as / }).count(), 50)
    await page.getByText('Showing up to 50 accounts, ordered by email.', { exact: false }).waitFor()
    const displayed = await page.getByRole('button', { name: /^Act as / }).allTextContents()
    const expected = [
      'customer@example.test',
      ...Array.from({ length: 55 }, (_, index) => `zz${index}@example.test`),
    ]
      .sort()
      .slice(0, 50)
      .map((email) => `Act as ${email}`)
    assert.deepEqual(
      displayed.map((text) => text.trim()),
      expected
    )
    await page.getByRole('button', { name: 'Act as customer@example.test' }).click()
    await page.getByText('Signed in as customer@example.test.', { exact: false }).waitFor()
    assert.equal(
      await database.from('masquerade_modes').update({
        started_at: '2019-12-31T23:00:00.000Z',
        expires_at: '2020-01-01T00:00:00.000Z',
      }),
      1
    )

    await page.goto('/masquerade/accounts')
    await page.getByRole('button', { name: 'Act as customer@example.test' }).waitFor()
    await page.getByRole('link', { name: 'Open their dashboard' }).waitFor({ state: 'hidden' })
    await page.getByText('You are acting as', { exact: false }).waitFor({ state: 'hidden' })

    // Status hides the expired mode, but its context token safely clears it before a new start.
    await page.getByRole('button', { name: 'Act as customer@example.test' }).click()
    await page.getByText('This page was out of date. Try again.', { exact: false }).waitFor()
    await db.assertHas('masquerade_modes', { state: 'idle', mode_id: null })
    await page.getByRole('button', { name: 'Act as customer@example.test' }).click()
    await page.waitForURL('**/dashboard')
    await page.goto('/masquerade/accounts')
    await page.getByText('You are acting as', { exact: false }).waitFor()
    await page.getByRole('button', { name: 'Stop masquerade' }).waitFor()
  })

  test('a restored workspace updates at its deadline and keeps the stop action', async ({
    visit,
  }) => {
    masqueradeOperatorEmails.add('operator@example.test')
    await User.create({ email: 'operator@example.test', password })
    await User.create({ email: 'customer@example.test', password })

    const page = await visit('/login')
    await page.getByLabel('Email').fill('operator@example.test')
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('heading', { name: 'Your account' }).waitFor()
    await page.goto('/masquerade/accounts')
    await page.getByRole('button', { name: 'Act as customer@example.test' }).click()
    await page.getByText('Signed in as customer@example.test.', { exact: false }).waitFor()

    await page.goto('/masquerade/accounts')
    await page.getByText('You are acting as', { exact: false }).waitFor()
    const deadline = Date.parse(
      (await page.locator('[data-masquerade-deadline]').getAttribute('data-masquerade-deadline'))!
    )
    await page.clock.install({ time: deadline - 3_000 })
    await page.reload()
    await page.getByText('You are acting as', { exact: false }).waitFor()
    const dispatchPageTransition = (type: 'pagehide' | 'pageshow') =>
      page.evaluate((eventType) => {
        const browser = globalThis as unknown as {
          dispatchEvent: (event: unknown) => boolean
          PageTransitionEvent: new (type: string, init: { persisted: boolean }) => unknown
        }
        browser.dispatchEvent(new browser.PageTransitionEvent(eventType, { persisted: true }))
      }, type)

    await dispatchPageTransition('pagehide')
    await page.clock.runFor(1_000)
    await dispatchPageTransition('pageshow')
    await page.getByText('You are acting as', { exact: false }).waitFor()

    await page.clock.runFor(2_001)
    await page
      .getByText('The persisted masquerade mode has expired for this page.', { exact: false })
      .waitFor()
    await page.getByRole('button', { name: 'Stop masquerade' }).waitFor()
    await page.getByRole('link', { name: 'Open their dashboard' }).waitFor({ state: 'hidden' })

    await page.clock.setFixedTime(deadline - 2_000)
    await page.reload()
    await page.getByText('You are acting as', { exact: false }).waitFor()
    await dispatchPageTransition('pagehide')
    await page.clock.setFixedTime(deadline + 1)
    await page.getByText('You are acting as', { exact: false }).waitFor()
    await dispatchPageTransition('pageshow')
    await page
      .getByText('The persisted masquerade mode has expired for this page.', { exact: false })
      .waitFor()
    await page.getByRole('button', { name: 'Stop masquerade' }).waitFor()
    await page.getByRole('link', { name: 'Open their dashboard' }).waitFor({ state: 'hidden' })
  })
})
