import { E_ACCOUNT_KIT_DELIVERY, E_ACCOUNT_KIT_POST_COMMIT } from '@kevinjohn/adonisjs-account-kit'
import type { HttpContext } from '@adonisjs/core/http'
import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import { ProofResponseHeaders } from '#services/token_page_headers'
import { ProofSession } from '#services/proof_session'
import { acceptInvitationValidator, invitationLinkValidator } from '#validators/invitation'

/**
 * The invitation link: choose a password to create the account and join the team. An invalid
 * token on submit is redirected to the sign-in page by the exception handler.
 */
export default class InvitationsController {
  async edit({ inertia, request, response }: HttpContext) {
    const { params } = await request.validateUsing(invitationLinkValidator)
    ProofResponseHeaders.apply(response)
    const invitation = await kit.invitations.inspect({ token: params.token })
    return inertia.render('auth/accept_invitation', {
      token: params.token,
      email: invitation?.email ?? null,
    })
  }

  async update({ response, request, logger, session, auth }: HttpContext) {
    const { fullName, password, params } = await request.validateUsing(acceptInvitationValidator)
    const proofSession = await ProofSession.current(auth)
    ProofResponseHeaders.apply(response)
    try {
      await kit.invitations.accept({
        token: params.token,
        password,
        registrationData: { fullName },
      })
    } catch (error) {
      // The account exists once acceptance commits, so a delivery or observer failure afterwards
      // is logged and the flow continues; anything else rethrows.
      if (!(error instanceof E_ACCOUNT_KIT_DELIVERY || error instanceof E_ACCOUNT_KIT_POST_COMMIT))
        throw error
      logger.error(
        { event: 'invitation_follow_up_failed' },
        'Acceptance committed but a follow-up failed'
      )
    }
    await ProofSession.revoke(proofSession)
    session.flash('masqueradeClearHistory', true)
    session.flash('success', 'Your account is ready. Sign in to open your team.')
    return response.redirect().withQs(false).toRoute('session.create')
  }
}
