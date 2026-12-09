import vine from '@vinejs/vine'
import { accountMessages, newPassword } from '#validators/account_fields'

/** Validates a password change: the current password and the new one typed twice. */
export const changePasswordValidator = vine.create({
  currentPassword: vine.string(),
  ...newPassword(),
})
changePasswordValidator.messagesProvider = accountMessages
