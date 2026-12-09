import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import {
  E_ACCOUNT_KIT_POST_COMMIT,
  E_ACCOUNT_KIT_DELIVERY,
  errors,
} from '@kevinjohn/adonisjs-account-kit'
import type { HttpContext } from '@adonisjs/core/http'
import { requestEmailChangeValidator } from '#validators/email_change'

/**
 * Shows the email settings and requests a change of address after the current password is
 * confirmed.
 */
export default class EmailChangesController {
  async edit({ auth, inertia }: HttpContext) {
    const user = auth.getUserOrFail()
    return inertia.render('settings/email', {
      email: user.email,
      pendingEmail:
        user.unverifiedEmail && user.unverifiedEmail !== user.email ? user.unverifiedEmail : null,
      canRequestChange: user.unverifiedEmail !== user.email,
    })
  }

  async store({ auth, request, response, session, logger }: HttpContext) {
    const { email, currentPassword } = await request.validateUsing(requestEmailChangeValidator)
    const user = auth.getUserOrFail()
    if (user.unverifiedEmail === user.email) {
      session.flash('error', 'Confirm your current address before changing it.')
      return response.redirect().back()
    }
    if (email === user.email) {
      session.flash(
        'error',
        'Enter a different address. Use Cancel pending change to keep this one.'
      )
      return response.redirect().back()
    }
    try {
      await kit.emailPasswordManagement.requestEmailChange({
        actorId: user.id,
        currentPassword,
        newEmail: email,
      })
    } catch (error) {
      // A taken address and a follow-up failure after the request committed become a flash on
      // the form; anything else rethrows for the exception handler.
      if (error instanceof errors.E_ACCOUNT_KIT_EMAIL_ALREADY_REGISTERED) {
        session.flash('error', 'This address cannot be used. Try another address.')
        return response.redirect().back()
      }
      if (!(error instanceof E_ACCOUNT_KIT_DELIVERY || error instanceof E_ACCOUNT_KIT_POST_COMMIT))
        throw error
      logger.error({ event: 'email_change_follow_up_failed' }, 'email change follow-up failed')
      session.flash(
        'error',
        'The request was saved, but a follow-up did not finish. Check the new address for a link and try again later if none arrives.'
      )
      return response.redirect().back()
    }
    session.flash(
      'success',
      'Check the new address for a confirmation link. Your current address still works until you confirm it.'
    )
    return response.redirect().toRoute('email_changes.edit')
  }
}
