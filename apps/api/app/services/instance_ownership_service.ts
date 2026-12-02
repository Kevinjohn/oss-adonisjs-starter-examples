import type { Trx, UserId } from '@kevinjohn/adonisjs-account-kit'
import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import admission from '@kevinjohn/adonisjs-account-admission/services/main'
import { errors } from '@kevinjohn/adonisjs-access-control'
import { canAccess, isOwner } from '#services/account_kit_authorization'

/** Leave an instance owner who can decide admissions when an owner deletes their account. */
export class InstanceOwnershipService {
  async assertCanDelete(userId: UserId, trx: Trx) {
    if (!(await isOwner(userId, trx))) return

    // Lock the role rows in order so concurrent deletions cannot both count the other owner.
    // Kit already holds the writer lock on SQLite.
    const owners: { user_id: UserId }[] = await trx
      .from('role_assignments')
      .select('user_id')
      .where('role', 'owner')
      .orderBy('id')
      .forUpdate()
    for (const { user_id: id } of owners) {
      if (String(id) === String(userId)) continue
      const owner = await kit.users.findById(id, trx)
      // An unclaimed account cannot pass the active-account gate for admission decisions.
      if (owner && owner.email !== owner.unverifiedEmail) {
        if ((await canAccess(owner, trx)) && (await admission.isAdmitted(id, trx))) return
      }
    }
    throw new errors.E_ACCESS_CONTROL_LAST_OWNER()
  }
}
