import vine from '@vinejs/vine'
import { accountMessages, password } from '#validators/account_fields'

/** Validates an invitation acceptance: the token, an optional full name and the new password. */
export const acceptInvitationValidator = vine.create({
  fullName: vine.string().trim().maxLength(255).optional(),
  password: password(),
  passwordConfirmation: password().sameAs('password'),
  params: vine.object({ token: vine.string() }),
})
acceptInvitationValidator.messagesProvider = accountMessages

/** The invitation link page reads only its token. */
export const invitationLinkValidator = vine.create({
  params: vine.object({ token: vine.string() }),
})
