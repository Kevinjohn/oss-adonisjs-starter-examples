import vine from '@vinejs/vine'
import { accountMessages, newPassword } from '#validators/account_fields'

/** Validates the verification link's token and the password the address owner sets. */
export const verifyEmailValidator = vine.create({
  ...newPassword(),
  params: vine.object({ token: vine.string() }),
})
verifyEmailValidator.messagesProvider = accountMessages

/** The verification link page reads only its token. */
export const emailVerificationLinkValidator = vine.create({
  params: vine.object({ token: vine.string() }),
})
