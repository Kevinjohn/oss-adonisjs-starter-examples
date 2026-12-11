import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { masqueradeEdge } from '@kevinjohn/adonisjs-masquerade/http'

export default class ShareMasqueradeStatusMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    // Shares `masquerade` and `masqueradeContextField()` only on authenticated effective-guard
    // routes, so public, login/logout and raw control routes stay outside the status store. Auth
    // admission is memoized for this request, so the page cannot observe a newer mode than the
    // handler was admitted under.
    await masqueradeEdge.shareEffective(ctx)
    return next()
  }
}
