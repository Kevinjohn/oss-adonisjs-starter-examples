import { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { TransactionManager } from '@kevinjohn/adonisjs-account-kit/transaction'
import runtime from '@kevinjohn/adonisjs-masquerade/services/main'
import accessControl from '#config/access_control'
import Team from '#models/team'
import User from '#models/user'
import {
  invitableRoles,
  showTeamValidator,
  teamValidator,
  updateTeamValidator,
} from '#validators/team'

/** Teams the signed-in account belongs to, and one team's page. */
export default class TeamsController {
  async index({ auth, inertia }: HttpContext) {
    const user = auth.getUserOrFail()
    const memberships = await accessControl.memberships.listForUser(user.id)
    const teams = await Team.query()
      .whereIn(
        'id',
        memberships.map((membership) => Number(membership.scopeId))
      )
      .orderBy('name')
      .orderBy('id')
    const rolesByScopeId = new Map(
      memberships.map((membership) => [Number(membership.scopeId), membership.role])
    )
    return inertia.render('teams/index', {
      teams: teams.map((team) => ({
        id: team.id,
        name: team.name,
        role: rolesByScopeId.get(team.id) ?? '',
      })),
    })
  }

  /** Creates the team and makes the signed-in account its owner, in one transaction. */
  async store({ auth, request, response }: HttpContext) {
    const { name } = await request.validateUsing(teamValidator)
    const user = auth.getUserOrFail()
    const team = await new TransactionManager(db).run(async (trx) => {
      const created = await Team.create({ name }, { client: trx })
      await accessControl.memberships.createFirstMember({
        scopeId: created.id,
        userId: user.id,
        trx,
      })
      return created
    })
    return response.redirect().toRoute('teams.show', { scopeId: team.id })
  }

  /** Behind `middleware.scope()`: only members reach it. */
  async show({ auth, bouncer, containerResolver, inertia, membership, request }: HttpContext) {
    const { params } = await request.validateUsing(showTeamValidator)
    const user = auth.getUserOrFail()
    await bouncer.authorize('team:read')
    const team = await Team.findOrFail(params.scopeId)
    const page = await accessControl.memberships.listForScope({
      actor: { id: user.id },
      scopeId: team.id,
      limit: 100,
    })
    const users = await User.query()
      .select('id', 'email')
      .whereIn(
        'id',
        page.items.map((item) => item.userId)
      )
    const emailsByUserId = new Map(users.map((member) => [member.id, member.email]))
    const { view: masquerade } = await runtime.admit(await containerResolver.make(HttpContext))
    return inertia.render('teams/show', {
      team: { id: team.id, name: team.name },
      role: membership?.role ?? '',
      members: page.items.map((item) => ({
        email: emailsByUserId.get(Number(item.userId)) ?? '',
        role: item.role,
      })),
      // Offer only what this request's masquerade mode lets through: renaming needs edit access,
      // and invitations are refused while masquerading.
      canWrite:
        (!masquerade.isMasquerading || masquerade.access === 'edit') &&
        (await bouncer.allows('team:write')),
      canInvite: !masquerade.isMasquerading && (await bouncer.allows('invitations:manage')),
      invitableRoles: [...invitableRoles],
    })
  }

  /** Renaming needs `team:write`: editors and above. */
  async update({ bouncer, request, response, session }: HttpContext) {
    const { name, params } = await request.validateUsing(updateTeamValidator)
    await bouncer.authorize('team:write')
    const team = await Team.findOrFail(params.scopeId)
    team.name = name
    await team.save()
    session.flash('success', 'Team renamed.')
    return response.redirect().status(303).toRoute('teams.show', { scopeId: team.id })
  }
}
