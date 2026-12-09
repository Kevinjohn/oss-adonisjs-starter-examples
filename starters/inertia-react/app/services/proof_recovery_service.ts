import type { HttpContext } from '@adonisjs/core/http'
import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import { parseProofRequest } from '#services/token_page_headers'

/**
 * Chooses where a failed proof-link form returns: the proof itself while it is still valid, or its
 * fallback page.
 */
export class ProofRecoveryService {
  /** Only an existing proof may retain its bearer URL during correctable form recovery. */
  async resolveRecoveryPath(request: HttpContext['request']) {
    const proof = parseProofRequest(request)
    if (!proof) return null
    if (!proof.token || !proof.path) return proof.fallback
    const input = { token: proof.token }
    const valid =
      proof.family === 'reset-password'
        ? await kit.passwordReset.inspect(input)
        : proof.family === 'verify-email'
          ? await kit.emailVerification.inspect(input)
          : proof.family === 'invitation'
            ? Boolean(await kit.invitations.inspect(input))
            : await kit.emailPasswordManagement.inspectEmailChange(input)
    return valid ? proof.path : proof.fallback
  }
}
