import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import type { HttpContext } from '@adonisjs/core/http'
import { prepareAccountDeletion } from '#config/account_kit'
import User from '#models/user'

/** Shows the deletion page and soft deletes the signed-in account on confirmation. */
export default class AccountDeletionController {
  /** Shows the confirmation page. */
  async show({ inertia }: HttpContext) {
    return inertia.render('account/delete', {})
  }

  /** Soft deletes the signed-in account and ends its sign-ins in the same transaction. */
  async destroy({ auth, response }: HttpContext) {
    const guard = auth.use('web')
    const current = await guard.current()
    await kit.authentication.changeRestriction({
      userId: current.userId,
      async change(account, trx) {
        await kit.authentication.currentInTransaction(current, trx)
        await prepareAccountDeletion(account, trx)
        const user = await User.findOrFail(account.id, { client: trx })
        await user.delete()
      },
    })
    await kit.authentication.revokeCredential(guard.forRequest())
    return response.redirect().toRoute('session.create')
  }
}
