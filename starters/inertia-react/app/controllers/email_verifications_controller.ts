import {
  E_ACCOUNT_KIT_DELIVERY,
  E_ACCOUNT_KIT_POST_COMMIT,
  isCommittedFailure,
} from '@kevinjohn/adonisjs-account-kit'
import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import type { HttpContext } from '@adonisjs/core/http'
import { ProofResponseHeaders } from '#services/token_page_headers'
import { ProofSession } from '#services/proof_session'
import {
  emailVerificationLinkValidator,
  verifyEmailValidator,
} from '#validators/email_verification'

/** Sends verification links and completes verification from the link the address owner opens. */
export default class EmailVerificationsController {
  async store({ auth, response, session, logger }: HttpContext) {
    let result: Awaited<ReturnType<typeof kit.emailVerification.send>>
    try {
      result = await kit.emailVerification.send({ userId: auth.getUserOrFail().id })
    } catch (error) {
      // The verification request may already be committed; log only a stable event to avoid exposing proof URLs.
      if (!isCommittedFailure(error)) throw error
      logger.error({ event: 'email_verification_resend_failed' }, 'verification resend failed')
      session.flash(
        'error',
        'The verification email could not be sent right now. Try again shortly.'
      )
      return response.redirect().back()
    }
    session.flash(
      'success',
      result === 'already_verified'
        ? 'Your email address is already confirmed.'
        : 'A current verification link may already be in your email. Requests within one minute may reuse that link without sending another message. Use this action if you need a verification link.'
    )
    return response.redirect().back()
  }

  async edit({ inertia, request, response }: HttpContext) {
    const { params } = await request.validateUsing(emailVerificationLinkValidator)
    ProofResponseHeaders.apply(response)
    const valid = await kit.emailVerification.inspect({ token: params.token })
    return inertia.render('auth/verify_email', { token: params.token, valid })
  }

  /**
   * The address owner sets the account password here, replacing the one chosen at signup, so
   * whoever registered the address cannot keep access. Every session ends, so sign in again.
   */
  async update({ request, response, session, logger, auth }: HttpContext) {
    const { password, params } = await request.validateUsing(verifyEmailValidator)
    const proofSession = await ProofSession.current(auth)
    try {
      await kit.emailVerification.complete({ token: params.token, password })
    } catch (error) {
      // The address is verified once this commits, so a delivery or observer failure afterwards
      // is logged and the flow continues; anything else rethrows.
      if (!(error instanceof E_ACCOUNT_KIT_DELIVERY || error instanceof E_ACCOUNT_KIT_POST_COMMIT))
        throw error
      logger.error(
        { event: 'email_verification_follow_up_failed' },
        'email verification follow-up failed'
      )
    }
    await ProofSession.revoke(proofSession)
    session.flash('masqueradeClearHistory', true)
    session.flash('success', 'Email confirmed. Sign in with your new password.')
    return response.redirect().withQs(false).toRoute('session.create')
  }
}
