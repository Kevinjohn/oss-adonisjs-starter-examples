import { E_ACCOUNT_KIT_DELIVERY, E_ACCOUNT_KIT_POST_COMMIT } from '@kevinjohn/adonisjs-account-kit'
import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import type { HttpContext } from '@adonisjs/core/http'
import { ProofResponseHeaders } from '#services/token_page_headers'
import { ProofSession } from '#services/proof_session'
import {
  forgotPasswordValidator,
  passwordResetLinkValidator,
  resetPasswordValidator,
} from '#validators/password_reset'

/** Requests a password reset link and resets the password from that link. */
export default class PasswordResetsController {
  async create({ inertia }: HttpContext) {
    return inertia.render('auth/forgot_password', {})
  }

  async store({ request, response, session, logger }: HttpContext) {
    const { email } = await request.validateUsing(forgotPasswordValidator)
    try {
      await kit.passwordReset.request({ email, clientKey: request.ip() })
    } catch (error) {
      // Only known addresses get an email, so a delivery failure must not change the response.
      if (!(error instanceof E_ACCOUNT_KIT_DELIVERY || error instanceof E_ACCOUNT_KIT_POST_COMMIT))
        throw error
      logger.error({ event: 'password_reset_follow_up_failed' }, 'password reset email failed')
    }
    // The same message for known and unknown addresses.
    session.flash('success', 'If an account exists for that address, we have sent a reset link.')
    return response.redirect().back()
  }

  /**
   * Checks the link without consuming it or changing the current browser session.
   */
  async edit({ inertia, request, response }: HttpContext) {
    const { params } = await request.validateUsing(passwordResetLinkValidator)
    ProofResponseHeaders.apply(response)
    const valid = await kit.passwordReset.inspect({ token: params.token })
    return inertia.render('auth/reset_password', { token: params.token, valid })
  }

  async update({ request, response, session, logger, auth }: HttpContext) {
    const { password, params } = await request.validateUsing(resetPasswordValidator)
    const proofSession = await ProofSession.current(auth)
    try {
      await kit.passwordReset.reset({ token: params.token, password })
    } catch (error) {
      // The new password stands once this commits, so a delivery or observer failure afterwards
      // is logged and the flow continues; anything else rethrows.
      if (!(error instanceof E_ACCOUNT_KIT_DELIVERY || error instanceof E_ACCOUNT_KIT_POST_COMMIT))
        throw error
      logger.error({ event: 'password_reset_follow_up_failed' }, 'password reset follow-up failed')
    }
    await ProofSession.revoke(proofSession)
    session.flash('masqueradeClearHistory', true)
    session.flash('success', 'Your password has been reset. Sign in with the new password.')
    return response.redirect().withQs(false).toRoute('session.create')
  }
}
