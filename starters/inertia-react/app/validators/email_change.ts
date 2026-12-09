import vine from '@vinejs/vine'
import { accountMessages, email } from '#validators/account_fields'

export const requestEmailChangeValidator = vine.create({
  email: email(),
  currentPassword: vine.string(),
})
requestEmailChangeValidator.messagesProvider = accountMessages
