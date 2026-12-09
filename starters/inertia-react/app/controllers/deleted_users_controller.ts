import User from '#models/user'
import { manageDeletedUsers } from '#abilities/main'
import type { HttpContext } from '@adonisjs/core/http'

/** Lists soft-deleted accounts to soft-delete administrators only. */
export default class DeletedUsersController {
  /** Lists soft-deleted accounts, most recently deleted first. */
  async index({ bouncer, inertia }: HttpContext) {
    await bouncer.authorize(manageDeletedUsers)
    const users = await User.onlyTrashed().orderBy('deleted_at', 'desc')
    return inertia.render('deleted_users', {
      users: users.map((user) => ({
        id: user.id,
        email: user.email,
        deletedAt: user.deletedAt?.toISODate() ?? '',
      })),
    })
  }
}
