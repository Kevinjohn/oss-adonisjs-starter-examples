import StaleBrowserSessionMiddleware from '@kevinjohn/adonisjs-account-kit/middleware/stale_browser_session'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'

/** Adds identity-history invalidation to Account Kit's stale session cleanup. */
export default class HistoryAwareStaleBrowserSessionMiddleware extends StaleBrowserSessionMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    // The configured web guard is checked by Account Kit's middleware immediately below.
    const guard = ctx.auth.use('web') as { sessionKeyName: string }
    const hadSignIn = ctx.session.get(guard.sessionKeyName) !== undefined
    if (!hadSignIn) return super.handle(ctx, next)

    return super.handle(ctx, async () => {
      if (ctx.session.get(guard.sessionKeyName) === undefined) {
        ctx.session.flash('masqueradeClearHistory', true)
      }
      return next()
    })
  }
}
