import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import type { HttpContext } from '@adonisjs/core/http'

/** Owns the managed browser sign-in lifecycle around proof completion. */
export class ProofSession {
  /** Captures the current managed sign-in before a proof changes credential state. */
  static async current(auth: HttpContext['auth']) {
    const guard = auth.use('web')
    if (!(await guard.check())) return
    const current = await guard.current()
    if (!current) return

    return { guard, current }
  }

  /** Revokes the browser's current managed sign-in after a proof succeeds. */
  static async revoke(session: Awaited<ReturnType<typeof ProofSession.current>>) {
    if (!session) return
    await kit.authentication.revokeCredential(
      session.guard.forRequest(),
      undefined,
      session.current
    )
  }
}
