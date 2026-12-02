import type { HttpContext } from '@adonisjs/core/http'
import { inject } from '@adonisjs/core'
import admission from '@kevinjohn/adonisjs-account-admission/services/main'
import { readAccountInput } from '#services/account_input'
import { AdmissionDecisionService } from '#services/admission_decision_service'
import { admissionListValidator } from '#validators/admission'
import { readAdmissionActor } from '#services/admission_actor'

/**
 * The account's own admission status and request, reachable while not admitted, and the owner's
 * list and decisions. The package sends no notification: this status is how a person learns the
 * decision.
 */
@inject()
export default class AdmissionsController {
  #decisions: AdmissionDecisionService

  constructor(decisions: AdmissionDecisionService) {
    this.#decisions = decisions
  }

  async show({ auth, session, response }: HttpContext) {
    const { decision } = await admission.current(readAccountInput({ auth, session }))
    return response.ok(decision)
  }

  async request({ auth, session, response }: HttpContext) {
    const record = await admission.request(readAccountInput({ auth, session }))
    return response.ok({ requestedAt: record.requestedAt })
  }

  async index({ auth, session, request, response }: HttpContext) {
    const actor = readAdmissionActor({ auth, session })
    const { status, cursor, limit } = await request.validateUsing(admissionListValidator)
    return response.ok(await admission.list({ ...actor, status, cursor, limit }))
  }

  async approve({ auth, session, response, params }: HttpContext) {
    return response.ok(
      await this.#decisions.apply(readAdmissionActor({ auth, session }), params.id, 'approve')
    )
  }

  async reject({ auth, session, response, params }: HttpContext) {
    return response.ok(
      await this.#decisions.apply(readAdmissionActor({ auth, session }), params.id, 'reject')
    )
  }

  async revoke({ auth, session, response, params }: HttpContext) {
    return response.ok(
      await this.#decisions.apply(readAdmissionActor({ auth, session }), params.id, 'revoke')
    )
  }
}
