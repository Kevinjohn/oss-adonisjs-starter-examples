import { test } from '@japa/runner'
import type { HttpContext } from '@adonisjs/core/http'
import {
  E_ACCOUNT_KIT_DELIVERY,
  errors,
  E_ACCOUNT_KIT_INVALID_INPUT,
  E_ACCOUNT_KIT_POST_COMMIT,
} from '@kevinjohn/adonisjs-account-kit'
import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import { errors as vineErrors } from '@vinejs/vine'
import NewAccountController from '#controllers/new_account_controller'

type Route = 'dashboard' | 'session.create'

test.group('Signup recovery', () => {
  function makeContext() {
    const flashes: Array<[string, string]> = []
    const historyFlags: boolean[] = []
    const routes: Route[] = []
    const loggedErrors: unknown[] = []
    const adapter = { strategy: 'session', name: 'web' }
    // These are the only context methods used by the signup action.
    const ctx = {
      request: {
        async validateUsing() {
          return {
            fullName: 'Signup Test',
            email: 'signup@example.test',
            password: 'SignupPass123!',
          }
        },
        ip: () => '127.0.0.1',
      },
      response: {
        redirect: () => ({
          toRoute(route: Route) {
            routes.push(route)
            return route
          },
        }),
      },
      auth: {
        use(name: string) {
          if (name !== 'web') throw new Error('Signup must use the raw web guard')
          return { forRequest: () => adapter }
        },
      },
      session: {
        flash(key: string, value: string | boolean) {
          if (key === 'masqueradeClearHistory' && typeof value === 'boolean')
            historyFlags.push(value)
          else if (typeof value === 'string') flashes.push([key, value])
        },
      },
      logger: { error: (...args: unknown[]) => loggedErrors.push(args) },
    } as unknown as HttpContext

    return { ctx, adapter, flashes, routes, loggedErrors, historyFlags }
  }

  function replaceMethod(target: object, key: string, value: unknown) {
    const original = Object.getOwnPropertyDescriptor(target, key)
    Object.defineProperty(target, key, { configurable: true, writable: true, value })
    return () => {
      if (original) Object.defineProperty(target, key, original)
      else Reflect.deleteProperty(target, key)
    }
  }

  test('keeps a committed account and offers verification resend after delivery fails', async ({
    assert,
    cleanup,
  }) => {
    const { ctx, adapter, flashes, routes, loggedErrors, historyFlags } = makeContext()
    let registered = false
    let loggedIn = false
    cleanup(
      replaceMethod(kit.registration, 'register', async () => {
        registered = true
        throw new E_ACCOUNT_KIT_DELIVERY('private mail transport detail')
      })
    )
    cleanup(
      replaceMethod(kit, 'authentication', {
        login: async (_input: unknown, selected: unknown) => {
          assert.strictEqual(selected, adapter)
          loggedIn = true
        },
      })
    )

    await new NewAccountController().store(ctx)

    assert.isTrue(registered)
    assert.isTrue(loggedIn)
    assert.deepEqual(historyFlags, [true])
    assert.deepEqual(routes, ['dashboard'])
    assert.equal(flashes.length, 1)
    assert.include(flashes[0]![1], 'account was created')
    assert.include(flashes[0]![1], 'resend action')
    assert.notInclude(flashes[0]![1], 'private mail transport detail')
    assert.lengthOf(loggedErrors, 1)
    // The event is logged, not the error: its cause can carry transport details.
    assert.notProperty((loggedErrors[0] as unknown[])[0] as object, 'err')
  })

  test('a signup that loses an address race gets the email field error', async ({
    assert,
    cleanup,
  }) => {
    const { ctx, flashes, routes } = makeContext()
    cleanup(
      replaceMethod(kit.registration, 'register', async () => {
        throw new errors.E_ACCOUNT_KIT_REGISTRATION_EMAIL_ALREADY_REGISTERED()
      })
    )
    const error = await new NewAccountController().store(ctx).catch((caught: unknown) => caught)
    assert.instanceOf(error, vineErrors.E_VALIDATION_ERROR)
    if (!(error instanceof vineErrors.E_VALIDATION_ERROR)) throw error
    assert.deepEqual(error.messages, [
      { field: 'email', rule: 'unique', message: 'This email address is already in use.' },
    ])
    assert.deepEqual(routes, [])
    assert.deepEqual(flashes, [])
  })

  test('does not claim account creation when registration fails before commit', async ({
    assert,
    cleanup,
  }) => {
    const { ctx, flashes, routes } = makeContext()
    let loggedIn = false
    cleanup(
      replaceMethod(kit.registration, 'register', async () => {
        throw new E_ACCOUNT_KIT_INVALID_INPUT('Registration was rejected')
      })
    )
    cleanup(
      replaceMethod(kit, 'authentication', {
        login: async () => {
          loggedIn = true
        },
      })
    )

    await assert.rejects(() => new NewAccountController().store(ctx))

    assert.isFalse(loggedIn)
    assert.deepEqual(flashes, [])
    assert.deepEqual(routes, [])
  })

  test('does not claim email delivery failed when a post-commit observer fails', async ({
    assert,
    cleanup,
  }) => {
    const { ctx, flashes, routes } = makeContext()
    cleanup(
      replaceMethod(kit.registration, 'register', async () => {
        throw new E_ACCOUNT_KIT_POST_COMMIT('private observer detail')
      })
    )
    cleanup(
      replaceMethod(kit, 'authentication', {
        login: async () => {},
      })
    )

    await new NewAccountController().store(ctx)

    assert.deepEqual(routes, ['dashboard'])
    assert.include(flashes[0]![1], 'account was created')
    assert.include(flashes[0]![1], 'follow-up step failed')
    assert.include(flashes[0]![1], 'may not have been sent')
    assert.notInclude(flashes[0]![1], 'could not be sent')
    assert.notInclude(flashes[0]![1], 'private observer detail')
  })

  for (const Failure of [E_ACCOUNT_KIT_DELIVERY, E_ACCOUNT_KIT_POST_COMMIT]) {
    test(`signup feedback stays truthful after ${Failure.name} when sign in also fails`, async ({
      assert,
      cleanup,
    }) => {
      const { ctx, flashes, routes } = makeContext()
      let loginAttempted = false
      cleanup(
        replaceMethod(kit.registration, 'register', async () => {
          throw new Failure('private follow-up detail')
        })
      )
      cleanup(
        replaceMethod(kit, 'authentication', {
          login: async () => {
            loginAttempted = true
            throw new Error('private login detail')
          },
        })
      )
      await new NewAccountController().store(ctx)
      assert.isTrue(loginAttempted)
      assert.deepEqual(routes, ['session.create'])
      assert.include(flashes[0]![1], 'Your account was created')
      assert.include(flashes[0]![1], 'Please sign in')
      assert.notInclude(flashes[0]![1], 'private')
      if (Failure === E_ACCOUNT_KIT_POST_COMMIT)
        assert.notInclude(flashes[0]![1], 'could not be sent')
      else assert.include(flashes[0]![1], 'dashboard resend action')
    })
  }

  test('preserves the account and directs the user to sign in if session login fails', async ({
    assert,
    cleanup,
  }) => {
    const { ctx, flashes, routes, loggedErrors } = makeContext()
    let registered = false
    let loginAttempted = false
    cleanup(
      replaceMethod(kit.registration, 'register', async () => {
        registered = true
        // Signup discards the successful registration payload, so the fake need not create it.
        return {} as never
      })
    )
    cleanup(
      replaceMethod(kit, 'authentication', {
        login: async () => {
          loginAttempted = true
          throw new Error('private session storage detail')
        },
      })
    )

    await new NewAccountController().store(ctx)

    assert.isTrue(registered)
    assert.isTrue(loginAttempted)
    assert.deepEqual(routes, ['session.create'])
    assert.equal(flashes.length, 1)
    assert.include(flashes[0]![1], 'account was created')
    assert.include(flashes[0]![1], 'sign in')
    assert.notInclude(flashes[0]![1], 'private session storage detail')
    assert.lengthOf(loggedErrors, 1)
  })
})
