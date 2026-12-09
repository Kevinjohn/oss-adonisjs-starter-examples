import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import {
  E_ACCOUNT_KIT_POST_COMMIT,
  E_ACCOUNT_KIT_DELIVERY,
  errors,
} from '@kevinjohn/adonisjs-account-kit'
import type { HttpContext } from '@adonisjs/core/http'
import { ProofResponseHeaders } from '#services/token_page_headers'
import { ProofSession } from '#services/proof_session'
import { emailChangeConfirmationValidator } from '#validators/email_change_confirmation'

/** The link sent to the new address. Opening it never changes this browser's signed-in identity. */
export default class EmailChangeConfirmationsController {
  async edit({ inertia, request, response }: HttpContext) {
    const { params } = await request.validateUsing(emailChangeConfirmationValidator)
    ProofResponseHeaders.apply(response)
    const valid = await kit.emailPasswordManagement.inspectEmailChange({ token: params.token })
    return inertia.render('auth/confirm_email_change', { token: params.token, valid })
  }

  async update({ request, session, response, logger, auth }: HttpContext) {
    const { params } = await request.validateUsing(emailChangeConfirmationValidator)
    const proofSession = await ProofSession.current(auth)
    try {
      await kit.emailPasswordManagement.completeEmailChange({ token: params.token })
    } catch (error) {
      // A spent or expired link goes back to sign-in with a flash; a delivery or observer failure
      // after the change committed is logged and the flow continues; anything else rethrows.
      if (error instanceof errors.E_ACCOUNT_KIT_INVALID_TOKEN) {
        session.flash('error', 'This link is invalid, already used, or expired.')
        return response.redirect().withQs(false).toRoute('session.create')
      }
      if (!(error instanceof E_ACCOUNT_KIT_DELIVERY || error instanceof E_ACCOUNT_KIT_POST_COMMIT))
        throw error
      logger.error({ event: 'email_change_follow_up_failed' }, 'email change follow-up failed')
    }
    await ProofSession.revoke(proofSession)
    session.flash('masqueradeClearHistory', true)
    session.flash('success', 'Email changed. Sign in with your new address.')
    return response.redirect().withQs(false).toRoute('session.create')
  }
}
