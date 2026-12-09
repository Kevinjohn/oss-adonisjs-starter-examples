import { E_ACCOUNT_KIT_DELIVERY, E_ACCOUNT_KIT_POST_COMMIT } from '@kevinjohn/adonisjs-account-kit'
import type { HttpContext } from '@adonisjs/core/http'
import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import { teamInvitationValidator } from '#validators/team'

/** Sends a team invitation. Access Control's callback decides who may invite to which role. */
export default class TeamInvitationsController {
  async store({ auth, bouncer, logger, request, response, session }: HttpContext) {
    const { email, role, params } = await request.validateUsing(teamInvitationValidator)
    await bouncer.authorize('invitations:manage')
    const actor = auth.getUserOrFail()
    const team = { scopeId: params.scopeId }
    try {
      await kit.invitations.send({ actorId: actor.id, email, role, scope: String(params.scopeId) })
    } catch (error) {
      // The invitation is saved once this commits, so a delivery or observer failure afterwards
      // becomes an error flash on the team page; anything else rethrows.
      if (!(error instanceof E_ACCOUNT_KIT_DELIVERY || error instanceof E_ACCOUNT_KIT_POST_COMMIT))
        throw error
      logger.error({ event: 'team_invitation_delivery_failed' }, 'Invitation could not be sent')
      session.flash(
        'error',
        error instanceof E_ACCOUNT_KIT_DELIVERY
          ? `The invitation to ${email} was saved, but the email could not be sent.`
          : `The invitation to ${email} was saved, but a follow-up step failed. The email may not have been sent.`
      )
      return response.redirect().toRoute('teams.show', team)
    }
    session.flash('success', `Invitation sent to ${email}.`)
    return response.redirect().toRoute('teams.show', team)
  }
}
