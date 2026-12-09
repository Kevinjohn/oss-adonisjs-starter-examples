import vine from '@vinejs/vine'
import { accountMessages, email, password } from '#validators/account_fields'

/** Roles a team admin may invite to. The owner role moves only by transfer. */
export const invitableRoles = ['viewer', 'editor', 'admin'] as const

const teamName = () => vine.string().trim().minLength(1).maxLength(100)

export const teamValidator = vine.create({
  name: teamName(),
})

export const updateTeamValidator = vine.create({
  name: teamName(),
  params: vine.object({ scopeId: vine.number() }),
})

export const teamInvitationValidator = vine.create({
  email: email(),
  role: vine.enum(invitableRoles),
  params: vine.object({ scopeId: vine.number() }),
})
teamInvitationValidator.messagesProvider = accountMessages

export const acceptInvitationValidator = vine.create({
  fullName: vine.string().trim().maxLength(255).optional(),
  password: password(),
  passwordConfirmation: password().sameAs('password'),
  params: vine.object({ token: vine.string() }),
})
acceptInvitationValidator.messagesProvider = accountMessages

export const showTeamValidator = vine.create({
  params: vine.object({ scopeId: vine.number() }),
})

/** The invitation link page reads only its token. */
export const invitationLinkValidator = vine.create({
  params: vine.object({ token: vine.string() }),
})
