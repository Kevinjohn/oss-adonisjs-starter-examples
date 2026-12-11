import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import runtime from '@kevinjohn/adonisjs-masquerade/services/main'

type SharedContext = HttpContext & {
  view?: { share(values: Record<string, unknown>): unknown }
  inertia?: { share(values: Record<string, unknown>): unknown }
}

/** Shares the masquerade status the request was admitted under with the view and Inertia pages. */
export default class ShareMasqueradeStatusMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    // Keep public, login/logout and raw control routes outside the status-store boundary.
    if (runtime.selectGuard(ctx).kind !== 'effective') return next()
    if (!(await ctx.auth.check())) return next()

    // Auth admission is memoized for this request. Share its projection so the
    // status UI cannot observe a newer mode than the handler was admitted under.
    const { view: masquerade } = await runtime.admit(ctx)
    // The page carries this mode's context token, so no shared cache may keep it.
    ctx.response.header('Cache-Control', 'private, no-store')
    // Sound because SharedContext only adds optional fields, and each one is checked before use.
    const sharedContext = ctx as SharedContext
    sharedContext.view?.share({ masquerade })
    sharedContext.inertia?.share({ masquerade })

    return next()
  }
}
