import vine from '@vinejs/vine'
import { accountMessages, email } from '#validators/account_fields'

/** Roles a team admin may invite to. The owner role moves only by transfer. */
export const invitableRoles = ['viewer', 'editor', 'admin'] as const

const teamName = () => vine.string().trim().minLength(1).maxLength(100)

/** Validates the name of a new team. */
export const teamValidator = vine.create({
  name: teamName(),
})

/** Validates a team rename: the team id and its new name. */
export const updateTeamValidator = vine.create({
  name: teamName(),
  params: vine.object({ scopeId: vine.number() }),
})

/** Validates a team invitation: the team id, the invited address and one invitable role. */
export const teamInvitationValidator = vine.create({
  email: email(),
  role: vine.enum(invitableRoles),
  params: vine.object({ scopeId: vine.number() }),
})
teamInvitationValidator.messagesProvider = accountMessages

/** Validates the team id of a team page. */
export const showTeamValidator = vine.create({
  params: vine.object({ scopeId: vine.number() }),
})
