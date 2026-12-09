import vine from '@vinejs/vine'

/** The confirmation link page and its submit read only the token. */
export const emailChangeConfirmationValidator = vine.create({
  params: vine.object({ token: vine.string() }),
})
