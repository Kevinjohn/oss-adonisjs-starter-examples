import { test } from '@japa/runner'
import type { HttpContext } from '@adonisjs/core/http'
import { errors } from '@kevinjohn/adonisjs-account-kit'
import HttpExceptionHandler from '#exceptions/handler'

test.group('committed failure report', () => {
  const link = 'http://localhost:3333/verify-email/SENTINELTOKENSENTINELTOKEN'

  for (const [name, Failure, failure] of [
    ['delivery', errors.E_ACCOUNT_KIT_DELIVERY, 'delivery'],
    ['post-commit', errors.E_ACCOUNT_KIT_POST_COMMIT, 'post_commit'],
  ] as const)
    test(`a ${name} failure logs its event, not its cause`, async ({ assert }) => {
      const logged: unknown[][] = []
      const record = (...args: unknown[]) => logged.push(args)
      const logger = { error: record, warn: record, info: record, fatal: record }
      // These are the only context values the committed-failure report reads.
      const ctx = { logger, request: { url: () => '/verify-email' } } as unknown as HttpContext
      const error = new Failure('Delivery failed', {
        cause: new Error(`SMTP rejected the message with ${link}`),
      })

      await new HttpExceptionHandler().report(error, ctx)

      assert.deepEqual(logged, [
        [
          { event: 'account_follow_up_failed', failure },
          'An account change was saved but a follow-up failed',
        ],
      ])
      assert.notInclude(JSON.stringify(logged), 'SENTINEL')
    })
})
