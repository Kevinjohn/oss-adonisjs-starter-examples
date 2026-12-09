import vine from '@vinejs/vine'
import { accountMessages, email } from '#validators/account_fields'

/** Validates a request to change the account email, confirmed by the current password. */
export const requestEmailChangeValidator = vine.create({
  email: email(),
  currentPassword: vine.string(),
})
requestEmailChangeValidator.messagesProvider = accountMessages
