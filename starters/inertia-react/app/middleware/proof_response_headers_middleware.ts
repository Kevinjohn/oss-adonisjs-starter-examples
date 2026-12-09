import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { parseProofRequest, ProofResponseHeaders } from '#services/token_page_headers'

/**
 * Sends no-store and no-referrer headers on every proof-link response, including redirects and
 * errors.
 */
export default class ProofResponseHeadersMiddleware {
  handle({ request, response }: HttpContext, next: NextFn) {
    if (parseProofRequest(request)) ProofResponseHeaders.apply(response)
    return next()
  }
}
