import vine from '@vinejs/vine'
import { accountMessages } from '#validators/account_fields'

/** Validates a profile update: an optional full name and the current password. */
export const updateProfileValidator = vine.create({
  fullName: vine.string().trim().maxLength(255).nullable().optional(),
  currentPassword: vine.string(),
})
updateProfileValidator.messagesProvider = accountMessages
