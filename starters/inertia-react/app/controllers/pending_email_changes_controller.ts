import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import type { HttpContext } from '@adonisjs/core/http'
import { cancelEmailChangeValidator } from '#validators/pending_email_change'

/** The address change waiting for confirmation. Canceling keeps the current address. */
export default class PendingEmailChangesController {
  async destroy({ auth, request, response, session }: HttpContext) {
    const { cancelCurrentPassword } = await request.validateUsing(cancelEmailChangeValidator)
    const user = auth.getUserOrFail()
    await kit.emailPasswordManagement.updateProfile({
      actorId: user.id,
      currentPassword: cancelCurrentPassword,
      email: user.email,
    })
    session.flash('success', 'The pending address change was canceled.')
    return response.redirect().toRoute('email_changes.edit')
  }
}
