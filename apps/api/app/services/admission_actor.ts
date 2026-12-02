import type { HttpContext } from '@adonisjs/core/http'
import type { AdmissionActorInput } from '@kevinjohn/adonisjs-account-admission/types'
import { errors } from '@kevinjohn/adonisjs-account-kit'
import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import { readTimestamp } from '@kevinjohn/adonisjs-account-kit/transaction'
import { readAccountInput } from '#services/account_input'
import { readAuthStrategy } from '#services/auth_strategy'

/** Capture the raw credential once, then verify it under Admission's account locks. */
export function readAdmissionActor(
  ctx: Pick<HttpContext, 'auth' | 'session'>
): AdmissionActorInput {
  const input = readAccountInput(ctx)
  const strategy = readAuthStrategy()
  const sessionId = strategy === 'session' ? ctx.session.sessionId : undefined

  return {
    actorId: input.userId,
    credential: 'live',
    async current({ trx }) {
      const account = await kit.authentication.currentInTransaction(input, trx)
      const table = strategy === 'session' ? 'sessions' : 'auth_access_tokens'
      const id = strategy === 'session' ? sessionId : input.tokenId
      if (id === undefined) throw new errors.E_ACCOUNT_KIT_INVALID_SESSION()
      const query = trx.from(table).where('id', id)
      // Kit owns account and credential checks. The untracked session reference also needs
      // its native store row; both strategies retain the native store's expiry check.
      if (trx.dialect.name !== 'better-sqlite3' && trx.dialect.name !== 'sqlite3') query.forUpdate()
      const credential = await query.first()
      if (!credential) throw new errors.E_ACCOUNT_KIT_INVALID_SESSION()
      const expiresAt = readTimestamp(credential.expires_at)
      if (
        (strategy === 'session' && !expiresAt) ||
        (expiresAt && expiresAt.toMillis() <= Date.now())
      )
        throw new errors.E_ACCOUNT_KIT_INVALID_SESSION()
      return account.id
    },
  }
}
