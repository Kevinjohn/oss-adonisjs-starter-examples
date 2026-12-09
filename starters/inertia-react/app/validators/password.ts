import vine from '@vinejs/vine'
import { accountMessages, newPassword } from '#validators/account_fields'

export const changePasswordValidator = vine.create({
  currentPassword: vine.string(),
  ...newPassword(),
})
changePasswordValidator.messagesProvider = accountMessages
