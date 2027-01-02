import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import app from '@adonisjs/core/services/app'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import limiter from '@adonisjs/limiter/services/main'
import User from '#models/user'
import { masqueradeOperatorEmails } from '#config/operators'
import { setupAccountDatabase } from '#tests/helpers/account_database'
import { FormSession } from '#tests/helpers/form_session'

const password = 'MasqueradePass123!'

test.group('masquerade', (group) => {
  async function createAccounts() {
    masqueradeOperatorEmails.add('operator@example.test')
    masqueradeOperatorEmails.add('second-operator@example.test')
    return {
      operator: await User.create({ email: 'operator@example.test', password }),
      // A changed password gives the customer a credential revision the operator's session lacks.
      customer: await User.create({
        email: 'customer@example.test',
        password,
        credentialsChangedAt: DateTime.now().minus({ days: 1 }),
      }),
      secondOperator: await User.create({ email: 'second-operator@example.test', password }),
    }
  }

  /** Opens the operator page and submits its start form for one account. */
  async function start(session: FormSession, target: User, access: 'view' | 'edit' = 'view') {
    await session.request('/masquerade/accounts')
    return session.request('/masquerade/start', {
      _masqueradeContext: session.field('_masqueradeContext') ?? '',
      targetId: String(target.id),
      access,
    })
  }

  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    return async () => {
      masqueradeOperatorEmails.clear()
      await cleanup()
    }
  })

  test('an operator acts as a customer, cannot change their password, then stops', async ({
    assert,
  }) => {
    const { operator, customer } = await createAccounts()
    const operatorPasswordHash = operator.password
    const customerPasswordHash = customer.password
    const session = new FormSession()
    await session.login(operator.email, password)

    const started = await start(session, customer)
    assert.equal(started.headers.get('location'), '/dashboard')
    await session.request('/dashboard')
    assert.include(session.html, 'Signed in as <strong>customer@example.test</strong>')
    const barMatch = session.html.match(
      /<adonisjs-masquerade-bar\b[^>]*>[\s\S]*?<\/adonisjs-masquerade-bar>/
    )
    assert.isNotNull(barMatch)
    const barFragment = barMatch![0]
    assert.include(barFragment, 'id="adonisjs-masquerade-bar"')
    assert.notInclude(barFragment, 'MASQUERADE ACTIVE')
    assert.include(barFragment, 'Masquerading as ')
    assert.include(barFragment, 'customer@example.test')
    assert.include(barFragment, 'View only')
    assert.include(barFragment, '<span data-masquerade-exit-label>Exit</span>')
    assert.include(barFragment, 'data-stop-url="/masquerade/stop"')

    await session.request('/settings/password')
    const refused = await session.request('/settings/password', {
      currentPassword: password,
      password: 'ChangedPass123!',
      passwordConfirmation: 'ChangedPass123!',
    })
    assert.equal(refused.status, 403)
    assert.deepEqual(await refused.json(), {
      errors: [
        {
          code: 'E_MASQUERADE_ACTION_BLOCKED',
          message: 'Action is blocked while masquerading',
          blockedBy: 'sensitive',
        },
      ],
    })
    // Authenticated proof flows must not bypass the same raw-account blocker.
    const proof = await session.request('/reset-password/unused-token')
    assert.equal(proof.status, 403)
    assert.deepInclude((await proof.json()) as object, {
      errors: [
        {
          code: 'E_MASQUERADE_ACTION_BLOCKED',
          message: 'Action is blocked while masquerading',
          blockedBy: 'sensitive',
        },
      ],
    })
    const stored = await User.findOrFail(customer.id)
    const storedOperator = await User.findOrFail(operator.id)
    assert.equal(stored.password, customerPasswordHash)
    assert.equal(storedOperator.password, operatorPasswordHash)

    await session.request('/masquerade/accounts')
    const stopped = await session.request('/masquerade/stop', {
      _masqueradeContext: session.field('_masqueradeContext') ?? '',
    })
    assert.equal(stopped.headers.get('location'), '/masquerade/accounts')
    await session.request('/dashboard')
    assert.include(session.html, 'Signed in as <strong>operator@example.test</strong>')
    assert.notInclude(session.html, 'id="adonisjs-masquerade-bar"')
  })

  test('an account can change its password while idle', async ({ assert }) => {
    const { operator } = await createAccounts()
    const session = new FormSession()
    await session.login(operator.email, password)

    const changed = await session.request('/settings/password', {
      currentPassword: password,
      password: 'ChangedPass123!',
      passwordConfirmation: 'ChangedPass123!',
    })
    assert.equal(changed.headers.get('location'), '/settings/password')
    const stored = await User.findOrFail(operator.id)
    assert.notEqual(stored.password, operator.password)
  })

  test('an operator can log out while masquerading', async ({ assert }) => {
    const { operator, customer } = await createAccounts()
    const session = new FormSession()
    await session.login(operator.email, password)
    await start(session, customer)

    await session.request('/dashboard')
    const loggedOut = await session.request('/logout', {})
    assert.equal(loggedOut.headers.get('location'), '/login')
    const after = await session.request('/dashboard')
    assert.equal(after.headers.get('location'), '/login')
  })

  test('an account that is not an operator cannot start', async ({ assert, db: dbAssert }) => {
    const { customer, operator } = await createAccounts()
    const session = new FormSession()
    await session.login(customer.email, password)

    await session.request('/masquerade/accounts')
    assert.include(session.html, 'Your account is not a masquerade operator.')
    // The page offers no form, so take the context token from the status endpoint.
    const status = await session.request('/masquerade', undefined, 'application/json')
    const { contextToken } = (await status.json()) as { contextToken: string }
    const refused = await session.request('/masquerade/start', {
      _masqueradeContext: contextToken,
      targetId: String(operator.id),
    })
    assert.equal(refused.headers.get('location'), '/masquerade/accounts')
    await session.request('/masquerade/accounts')
    assert.include(session.html, 'You cannot act as that account.')
    await dbAssert.assertMissing('masquerade_modes', { state: 'active' })
    await session.request('/dashboard')
    assert.include(session.html, 'Signed in as <strong>customer@example.test</strong>')
  })

  test('an operator cannot act as another operator', async ({ assert }) => {
    const { operator, secondOperator } = await createAccounts()
    const session = new FormSession()
    await session.login(operator.email, password)

    await session.request('/masquerade/accounts')
    assert.notInclude(session.html, 'second-operator@example.test')
    await start(session, secondOperator)
    await session.request('/masquerade/accounts')
    assert.include(session.html, 'You cannot act as that account.')
    await session.request('/dashboard')
    assert.include(session.html, 'Signed in as <strong>operator@example.test</strong>')
  })

  test('custom masquerade bar script handles 503, 429, 409, timeout, JSONP and countdown expiry', async ({
    assert,
  }) => {
    const scriptSource = await readFile(app.makePath('resources/masquerade_bar/bar.js'), 'utf8')
    const runScript = (options: {
      now?: number
      expiresAt: string
      fetchImpl?: (url: string, init: Record<string, unknown>) => Promise<unknown>
    }) => {
      const countdown = { textContent: '' }
      const feedback = { textContent: '', title: '' }
      const desktopLabel = {
        textContent: 'Exit support view',
        classList: { contains: (name: string) => name === 'masquerade-dock__exit-label' },
      }
      const mobileLabel = {
        textContent: 'Exit',
        classList: { contains: (name: string) => name === 'masquerade-dock__exit-short' },
      }
      const button = {
        disabled: false,
        querySelectorAll: () => [desktopLabel, mobileLabel],
      }
      let submitHandler: ((event: { preventDefault: () => void }) => Promise<void>) | undefined
      const form = {
        querySelector: () => button,
        addEventListener: (
          event: string,
          fn: (e: { preventDefault: () => void }) => Promise<void>
        ) => {
          if (event === 'submit') submitHandler = fn
        },
      }
      const assignedUrls: string[] = []
      let intervalFn: (() => void) | undefined
      let intervalCleared = false
      let timeout: (() => void) | undefined
      let currentNow = options.now ?? Date.now()
      const windowObj = {
        fetch: options.fetchImpl ?? (async () => ({ ok: true, status: 200, type: 'basic' })),
        location: {
          href: 'https://app.test/dashboard#top',
          assign: (url: string) => assignedUrls.push(url),
        },
        setInterval: (fn: () => void) => {
          intervalFn = fn
          return 1
        },
        clearInterval: () => {
          intervalCleared = true
        },
        setTimeout: (callback: () => void, delay: number) => {
          assert.equal(delay, 15_000)
          timeout = callback
          return 2
        },
        clearTimeout: (id: number) => {
          assert.equal(id, 2)
          timeout = undefined
        },
      }
      const root = {
        querySelector: (selector: string) => {
          if (selector === '[data-masquerade-countdown]') return countdown
          if (selector === '[data-masquerade-feedback]') return feedback
          if (selector === '[data-masquerade-stop]') return form
          return null
        },
      }
      const fn = runInNewContext(`(function(root, state, host){ ${scriptSource} })`, {
        window: windowObj,
        URL,
        URLSearchParams,
        AbortController,
        Date: { now: () => currentNow, parse: (value: string) => Date.parse(value) },
        Math,
        Number,
        String,
        Array,
      }) as (r: unknown, s: unknown, h: unknown) => void
      fn(
        root,
        {
          expiresAt: options.expiresAt,
          stopUrl: '/masquerade/stop',
          redirectAfterStop: '/masquerade/accounts',
          contextToken: '1.abc',
          csrfToken: 'csrf-1',
        },
        { isConnected: true }
      )
      return {
        countdown,
        feedback,
        button,
        desktopLabel,
        mobileLabel,
        assignedUrls,
        submit: () => submitHandler?.({ preventDefault: () => {} }),
        advanceNow: (ms: number) => {
          currentNow += ms
        },
        tick: () => intervalFn?.(),
        timeout: () => timeout,
        wasIntervalCleared: () => intervalCleared,
      }
    }

    const baseNow = Date.parse('2026-12-27T12:00:00.000Z')
    const timerRun = runScript({
      now: baseNow,
      expiresAt: new Date(baseNow + 2000).toISOString(),
    })
    assert.equal(timerRun.countdown.textContent, '0:02')
    timerRun.advanceNow(2500)
    timerRun.tick()
    assert.equal(timerRun.countdown.textContent, 'Expired')
    assert.isTrue(timerRun.wasIntervalCleared())

    const errorCases: Array<[string, () => Promise<unknown>, string]> = [
      ['503', async () => ({ ok: false, status: 503, type: 'basic' }), 'Could not confirm exit'],
      ['429', async () => ({ ok: false, status: 429, type: 'basic' }), 'Too many attempts'],
      ['409', async () => ({ ok: false, status: 409, type: 'basic' }), 'Session changed'],
      [
        'jsonp',
        async () => ({
          ok: true,
          status: 200,
          type: 'basic',
          headers: new Headers({ 'content-type': 'application/jsonp' }),
          json: async () => ({ isMasquerading: false }),
        }),
        'Could not confirm exit',
      ],
      [
        'lost response',
        async () => {
          throw new TypeError('Network connection lost')
        },
        'reload to check status',
      ],
    ]
    for (const [label, fetchImpl, expected] of errorCases) {
      const run = runScript({
        expiresAt: new Date(baseNow + 60_000).toISOString(),
        fetchImpl,
      })
      await run.submit()
      assert.deepEqual(run.assignedUrls, [], label)
      assert.include(run.feedback.textContent, expected, label)
      assert.isFalse(run.button.disabled, label)
      assert.equal(run.desktopLabel.textContent, 'Exit support view', label)
      assert.equal(run.mobileLabel.textContent, 'Exit', label)
    }

    for (const phase of ['request', 'body']) {
      const reading = Promise.withResolvers<void>()
      const run = runScript({
        expiresAt: new Date(baseNow + 60_000).toISOString(),
        fetchImpl: async (_url, init) => {
          const signal = init.signal as AbortSignal
          const pending = () => {
            reading.resolve()
            return new Promise((_, reject) => {
              signal.addEventListener('abort', () => reject(signal.reason), { once: true })
            })
          }
          if (phase === 'request') return pending()
          return {
            ok: true,
            headers: new Headers({ 'content-type': 'application/json' }),
            json: pending,
          }
        },
      })
      const submitted = run.submit()
      await reading.promise
      assert.isTrue(run.button.disabled)
      assert.isFunction(run.timeout())
      run.timeout()!()
      await submitted
      assert.include(run.feedback.textContent, 'Request timed out', phase)
      assert.deepEqual(run.assignedUrls, [])
      assert.isFalse(run.button.disabled)
      assert.isUndefined(run.timeout())
    }

    const okRun = runScript({
      expiresAt: new Date(baseNow + 60_000).toISOString(),
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        type: 'basic',
        headers: new Headers({ 'content-type': 'application/json; charset=utf-8' }),
        json: async () => ({ isMasquerading: false }),
      }),
    })
    await okRun.submit()
    assert.deepEqual(okRun.assignedUrls, ['/masquerade/accounts'])
  })
})
