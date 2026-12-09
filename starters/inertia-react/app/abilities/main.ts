/*
|--------------------------------------------------------------------------
| Bouncer abilities
|--------------------------------------------------------------------------
|
| The application's own abilities. Access Control adds one ability per permission key in
| `app/middleware/initialize_bouncer_middleware.ts`.
|
*/

import { AuthorizationResponse, Bouncer } from '@adonisjs/bouncer'
import type User from '#models/user'
import { isSoftDeleteAdmin } from '#services/soft_delete_admins'

/** Only a soft delete administrator may list and restore deleted accounts. */
export const manageDeletedUsers = Bouncer.ability((user: User) => {
  if (isSoftDeleteAdmin(user)) return true
  return AuthorizationResponse.deny('Only a soft delete administrator can manage deleted accounts')
})
