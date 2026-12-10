import { test } from '@japa/runner'
import router from '@adonisjs/core/services/router'

test.group('browser write origin', () => {
  test('every write route checks the browser origin first; only proof forms accept a null origin', ({
    assert,
  }) => {
    const proofForms = [
      '/verify-email/:token',
      '/reset-password/:token',
      '/confirm-email/:token',
      '/invitation/:token',
    ]
    const writes = Object.values(router.toJSON())
      .flat()
      .filter((route) => route.methods.some((method) => !['GET', 'HEAD'].includes(method)))
    assert.includeMembers(
      writes.map((route) => route.pattern),
      proofForms
    )
    for (const route of writes) {
      // Router middleware runs on every route first; route and group middleware follow it.
      const [first] = [...route.middleware.all()].filter(
        (entry) => typeof entry === 'function' || 'args' in entry
      )
      assert.deepInclude(
        first,
        {
          name: 'browserWriteOrigin',
          args: proofForms.includes(route.pattern) ? { proofForm: true } : undefined,
        },
        route.pattern
      )
    }
  })
})
