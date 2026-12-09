import type { HttpContext } from '@adonisjs/core/http'

/**
 * Sends no-store and no-referrer headers on an application-owned bearer-proof response, including
 * redirects and errors.
 */
export class ProofResponseHeaders {
  /** Protects a response that uses a one-time proof. */
  static apply(response: HttpContext['response']) {
    response.header('Cache-Control', 'no-store')
    response.header('Referrer-Policy', 'no-referrer')
  }
}

/**
 * Parses a request for an application-owned proof route, before routing or body parsing, or returns
 * null for any other request.
 */
export function parseProofRequest(request: HttpContext['request']) {
  if (!['GET', 'POST'].includes(request.method())) return null
  const match = /^\/(reset-password|verify-email|confirm-email|invitation)\/([^/]+)\/?$/.exec(
    request.url()
  )
  if (!match) return null
  const family = match[1]
  const fallback = family === 'reset-password' ? '/forgot-password' : '/login'
  let token: string
  try {
    token = decodeURIComponent(match[2])
  } catch {
    // Malformed percent-encoding cannot be a token, so the route is treated as an invalid proof.
    return { family, fallback, token: null, path: null }
  }
  const shaped =
    /^[A-Za-z0-9_-]{22,86}$/.test(token) &&
    Buffer.from(token, 'base64url').toString('base64url') === token
  return {
    family,
    fallback,
    token: shaped ? token : null,
    path: shaped ? `/${family}/${encodeURIComponent(token)}` : null,
  }
}
