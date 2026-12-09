import { test } from '@japa/runner'
import type { HttpContext } from '@adonisjs/core/http'
import InertiaMiddleware from '#middleware/inertia_middleware'

test.group('Shared Inertia props', () => {
  function buildSharedProps(user: {
    email: string
    unverifiedEmail: string | null
    emailVerifiedAt: unknown
  }) {
    const account = { id: 1, fullName: null, ...user }
    // The test supplies only the context members read by the shared props middleware.
    const ctx = {
      auth: { user: account, use: () => ({ user: account }) },
      request: { plainCookie: () => 'light', header: () => undefined },
      inertia: { always: (value: unknown) => value },
      session: { flashMessages: { get: (_key: string, fallback: unknown) => fallback } },
    } as unknown as HttpContext
    // The fake always wrapper returns the original boolean rather than a branded Inertia prop.
    return new InertiaMiddleware().share(ctx) as unknown as { emailVerified: boolean }
  }

  test('emailVerified follows the package rule, not emailVerifiedAt', ({ assert }) => {
    // An existing user from before the migration: both columns are null, and the account is active.
    assert.isTrue(
      buildSharedProps({ email: 'old@example.test', unverifiedEmail: null, emailVerifiedAt: null })
        .emailVerified
    )
    assert.isFalse(
      buildSharedProps({
        email: 'new@example.test',
        unverifiedEmail: 'new@example.test',
        emailVerifiedAt: null,
      }).emailVerified
    )
  })
})
