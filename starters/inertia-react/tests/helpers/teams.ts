import db from '@adonisjs/lucid/services/db'
import { TransactionManager } from '@kevinjohn/adonisjs-account-kit/transaction'
import accessControl from '#config/access_control'
import { TeamFactory } from '#database/factories/team_factory'
import type User from '#models/user'

/** Creates a team owned by `owner` with `member` as a viewer, and returns its id. */
export async function createTeam(owner: User, member: User) {
  return new TransactionManager(db).run(async (trx) => {
    const team = await TeamFactory.client(trx).create()
    await accessControl.memberships.createFirstMember({ scopeId: team.id, userId: owner.id, trx })
    await accessControl.memberships.grant({
      scopeId: team.id,
      userId: member.id,
      role: 'viewer',
      trx,
    })
    return team.id
  })
}
