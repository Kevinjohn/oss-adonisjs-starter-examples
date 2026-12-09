import { publicOrigin } from '#config/public_origin'
import { parseProofRequest } from '#services/token_page_headers'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { E_ORIGIN_GUARD_REJECTED, isTrustedUnsafeOrigin } from '@kevinjohn/adonisjs-origin-guard'

export default class BrowserWriteOriginMiddleware {
  async handle({ request }: HttpContext, next: NextFn) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method())) return next()

    const origin = request.header('origin')
    const fetchSite = request.header('sec-fetch-site')
    // Clients that omit browser origin metadata still pass through Shield's CSRF check.
    if (origin === undefined && fetchSite === undefined) return next()
    // A native proof form's no-referrer policy can serialize a same-origin POST as Origin: null.
    if (origin === 'null' && fetchSite === 'same-origin' && parseProofRequest(request)) {
      return next()
    }
    if (!isTrustedUnsafeOrigin({ origin, fetchSite }, { publicOrigin })) {
      throw new E_ORIGIN_GUARD_REJECTED()
    }
    return next()
  }
}
