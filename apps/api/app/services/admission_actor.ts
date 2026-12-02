import type { HttpContext } from '@adonisjs/core/http'
import type { AdmissionActorInput } from '@kevinjohn/adonisjs-account-admission/types'
import { readIsoTimestamp, readTimestamp } from '@kevinjohn/adonisjs-account-kit/transaction'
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
      const table = strategy === 'session' ? 'sessions' : 'auth_access_tokens'
      const id = strategy === 'session' ? sessionId : input.tokenId
      if (id === undefined) return null
      const query = trx.from(table).where('id', id)
      if (strategy === 'access_tokens') query.where('tokenable_id', input.userId)
      // Admission already owns Account Kit's SQLite writer lock.
      if (trx.dialect.name !== 'better-sqlite3' && trx.dialect.name !== 'sqlite3') query.forUpdate()
      const credential = await query.first()
      if (!credential) return null
      const expiresAt = readTimestamp(credential.expires_at)
      if (strategy === 'session' && !expiresAt) return null
      if (expiresAt && expiresAt.toMillis() <= Date.now()) return null
      if (strategy === 'session') {
        const user = await trx
          .from('users')
          .select('credentials_changed_at')
          .where('id', input.userId)
          .first()
        if (!user || !Object.hasOwn(input, 'revision')) return null
        if (input.revision !== readIsoTimestamp(user.credentials_changed_at)) return null
      }
      return input.userId
    },
  }
}
