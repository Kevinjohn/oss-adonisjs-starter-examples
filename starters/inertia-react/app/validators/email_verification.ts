import vine from '@vinejs/vine'
import { accountMessages, newPassword } from '#validators/account_fields'

export const verifyEmailValidator = vine.create({
  ...newPassword(),
  params: vine.object({ token: vine.string() }),
})
verifyEmailValidator.messagesProvider = accountMessages

/** The verification link page reads only its token. */
export const emailVerificationLinkValidator = vine.create({
  params: vine.object({ token: vine.string() }),
})
