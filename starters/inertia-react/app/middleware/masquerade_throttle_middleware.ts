import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { startMasqueradeLimiter, stopMasqueradeLimiter } from '#start/masquerade_limiter'

type ThrottleAction = 'start' | 'stop'

/** Applies the budget for the requested masquerade transition to the authenticated operator. */
export default class MasqueradeThrottleMiddleware {
  handle(ctx: HttpContext, next: NextFn, options: { action: ThrottleAction }) {
    const throttle = options.action === 'start' ? startMasqueradeLimiter : stopMasqueradeLimiter
    return throttle(ctx, next)
  }
}
