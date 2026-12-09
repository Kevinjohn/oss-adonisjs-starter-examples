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

/** Returns the `adonis-session` cookie a response sets, as a `name=value` pair, or undefined. */
export function cookie(response: Response) {
  return response.headers
    .getSetCookie()
    .find((value) => value.startsWith('adonis-session='))
    ?.split(';', 1)[0]
}

/** Requests the dashboard with the given cookie header, without following redirects. */
export function dashboard(cookieHeader: string) {
  return fetch(new URL('/dashboard', process.env.APP_URL!), {
    headers: { cookie: cookieHeader },
    redirect: 'manual',
  })
}

/** Reads the user's credentials revision, `credentials_changed_at`, from the database. */
export async function revision(user: User) {
  const row = await db.from('users').select('credentials_changed_at').where('id', user.id).first()
  // Sound because Account Kit writes this nullable column as formatted text, returned as is.
  return row.credentials_changed_at as string | null
}
