import type User from '#models/user'

/**
 * Reports whether the account may list and restore deleted accounts. Only operators may grant this
 * flag.
 */
export function isSoftDeleteAdmin(user: User) {
  return [true, 1].includes(user.isSoftDeleteAdmin)
}
