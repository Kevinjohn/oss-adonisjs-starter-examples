import User from '#models/user'
import { manageDeletedUsers } from '#abilities/main'
import type { HttpContext } from '@adonisjs/core/http'
import { restoreUserValidator } from '#validators/user_restoration'

/** Restores one soft-deleted account. */
export default class UserRestorationsController {
  async store({ bouncer, request, response, session }: HttpContext) {
    const { params } = await request.validateUsing(restoreUserValidator)
    await bouncer.authorize(manageDeletedUsers)
    const user = await User.onlyTrashed().where('id', params.id).firstOrFail()
    await user.restore()
    session.flash('success', `${user.email} is restored.`)
    return response.redirect().toRoute('deleted_users.index')
  }
}
