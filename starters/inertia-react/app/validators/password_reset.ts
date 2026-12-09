import vine from '@vinejs/vine'
import { accountMessages, email, newPassword } from '#validators/account_fields'

export const forgotPasswordValidator = vine.create({
  email: email(),
})
forgotPasswordValidator.messagesProvider = accountMessages

export const resetPasswordValidator = vine.create({
  ...newPassword(),
  params: vine.object({ token: vine.string() }),
})
resetPasswordValidator.messagesProvider = accountMessages

/** The reset link page reads only its token. */
export const passwordResetLinkValidator = vine.create({
  params: vine.object({ token: vine.string() }),
})
