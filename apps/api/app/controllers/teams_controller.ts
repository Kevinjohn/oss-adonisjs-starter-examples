import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { TransactionManager } from '@kevinjohn/adonisjs-account-kit/transaction'
import { withMasqueradeContext } from '@kevinjohn/adonisjs-audit-log/adapters'
import auditLog from '@kevinjohn/adonisjs-audit-log/services/main'
import type { AuditEventInput } from '@kevinjohn/adonisjs-audit-log/types'
import accessControl from '#config/access_control'
import Team from '#models/team'
import { readAuthStrategy } from '#services/auth_strategy'
import { teamValidator } from '#validators/account_kit'

/** Teams: Access Control memberships scope every route under `/teams/:scopeId`. */
export default class TeamsController {
  /** Creates the team and makes the caller its owner, in one transaction. */
  async store({ auth, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const { name } = await request.validateUsing(teamValidator)
    const team = await new TransactionManager(db).run(async (trx) => {
      const created = await Team.create({ name }, { client: trx })
      await accessControl.memberships.createFirstMember({
        scopeId: created.id,
        userId: user.id,
        trx,
      })
      return created
    })
    return response.created({ id: team.id, name: team.name })
  }

  /** Any member: `team:read` is the viewer role and above. */
  async show({ bouncer, membership, params, response }: HttpContext) {
    await bouncer.authorize('team:read')
    const team = await Team.findOrFail(params.scopeId)
    return response.ok({
      id: team.id,
      name: team.name,
      membership: accessControl.buildClientMembership(membership),
    })
  }

  /** Renaming needs `team:write`: editors and above. */
  async update({ auth, bouncer, masqueradeAuditFields, params, request, response }: HttpContext) {
    await bouncer.authorize('team:write')
    const { name } = await request.validateUsing(teamValidator)
    const user = auth.getUserOrFail()
    const baseEvent: AuditEventInput = {
      action: 'team.renamed',
      outcome: 'succeeded',
      source: 'app',
      actor: { kind: 'user', id: user.id },
      scope: { type: 'team', id: params.scopeId },
      subject: { type: 'team', id: params.scopeId },
      requestId: request.id(),
      metadata: { name },
    }
    const auditEvent =
      readAuthStrategy() === 'access_tokens'
        ? withMasqueradeContext(baseEvent, await masqueradeAuditFields())
        : baseEvent

    const team = await new TransactionManager(db).run(async (trx) => {
      const existing = await Team.query({ client: trx }).where('id', params.scopeId).firstOrFail()
      existing.name = name
      await existing.save()
      await auditLog.record(auditEvent, { client: trx })
      return existing
    })
    return response.ok({ id: team.id, name: team.name })
  }
}
