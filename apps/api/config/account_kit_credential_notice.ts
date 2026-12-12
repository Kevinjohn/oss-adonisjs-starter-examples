import type { AccountUser, CredentialChangeContext, Trx } from '@kevinjohn/adonisjs-account-kit'
import { fromAccountKitCredentialChange } from '@kevinjohn/adonisjs-audit-log/adapters'

export async function onCredentialsChangedTransaction(
  user: AccountUser,
  context: CredentialChangeContext,
  trx: Trx
) {
  const { default: auditLog } = await import('@kevinjohn/adonisjs-audit-log/services/main')
  await auditLog.record(fromAccountKitCredentialChange(user, context), { client: trx })

  if (context.operation !== 'password_reset' && context.operation !== 'password_change') return

  await trx.table('account_kit_outbox').insert({
    user_id: user.id,
    operation: context.operation,
    operation_id: context.operationId,
    recipient_email: user.email,
    created_at: new Date(),
  })
}
