import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import { TransactionManager } from '@kevinjohn/adonisjs-account-kit/transaction'
import accessControl from '#config/access_control'
import { UserFactory } from '#database/factories/user_factory'
import type User from '#models/user'
import { createOwnedTeam, grantAdmission } from '#tests/helpers/admission'

export async function setupMember(password: string, isOwner = false) {
  const member = await UserFactory.merge({
    email: 'member@example.test',
    password,
    emailVerifiedAt: DateTime.utc(),
  }).create()
  const other = await UserFactory.merge({
    email: 'other@example.test',
    password,
    emailVerifiedAt: DateTime.utc(),
  }).create()
  await grantAdmission(member)
  await grantAdmission(other)
  await db
    .from('account_admissions')
    .where('user_id', other.id)
    .update({ approval_actor_kind: 'user', approval_actor_id: member.id })
  const scope = await createOwnedTeam(isOwner ? member : other)
  await new TransactionManager(db).run((trx) =>
    accessControl.memberships.grant({
      scopeId: scope,
      userId: isOwner ? other.id : member.id,
      role: isOwner ? 'admin' : 'viewer',
      trx,
    })
  )
  return { member, other, scope }
}

export async function credentialRevision(user: User) {
  const row = await db.from('users').select('credentials_changed_at').where('id', user.id).first()
  return row.credentials_changed_at as string | null
}
