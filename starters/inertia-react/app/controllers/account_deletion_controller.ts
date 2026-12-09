import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import { errors as accessControlErrors } from '@kevinjohn/adonisjs-access-control'
import type { HttpContext } from '@adonisjs/core/http'
import { prepareAccountDeletion } from '#config/account_kit'
import User from '#models/user'
import { accountDeletionHeadersValidator } from '#validators/account_deletion'

/** Shows the deletion page and soft deletes the signed-in account on confirmation. */
export default class AccountDeletionController {
  /** Shows the confirmation page. */
  async show({ inertia }: HttpContext) {
    return inertia.render('account/delete', {})
  }

  /** Soft deletes the signed-in account and ends its sign-ins in the same transaction. */
  async destroy({ auth, request, response, session }: HttpContext) {
    const guard = auth.use('web')
    const current = await guard.current()
    try {
      await kit.authentication.changeRestriction({
        userId: current.userId,
        async change(account, trx) {
          await kit.authentication.currentInTransaction(current, trx)
          await prepareAccountDeletion(account, trx)
          const user = await User.findOrFail(account.id, { client: trx })
          await user.delete()
        },
      })
    } catch (error) {
      // The ownership guard refuses deletion without changing the account or its session.
      if (!(error instanceof accessControlErrors.E_ACCESS_CONTROL_LAST_OWNER)) throw error
      const { headers } = await request.validateUsing(accountDeletionHeadersValidator)
      const html =
        headers.accept?.includes('text/html') && request.accepts(['html', 'json']) === 'html'
      if (!headers['x-inertia'] && !html) throw error
      session.flash('error', 'Transfer ownership of your teams before deleting your account.')
      return response.redirect().toRoute('account_deletion.show')
    }
    await kit.authentication.revokeCredential(guard.forRequest())
    session.flash('masqueradeClearHistory', true)
    return response.redirect().toRoute('session.create')
  }
}
