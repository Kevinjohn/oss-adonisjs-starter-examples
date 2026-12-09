import db from '@adonisjs/lucid/services/db'
import type User from '#models/user'

/** Reads the user's credentials revision, `credentials_changed_at`, from the database. */
export async function readCredentialsRevision(user: User) {
  const row = await db.from('users').select('credentials_changed_at').where('id', user.id).first()
  // Sound because Account Kit writes this nullable column as formatted text, returned as is.
  return row.credentials_changed_at as string | null
}
