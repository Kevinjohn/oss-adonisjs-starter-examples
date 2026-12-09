import vine from '@vinejs/vine'

/** Validates the id of the deleted account to restore. */
export const restoreUserValidator = vine.create({
  params: vine.object({ id: vine.number() }),
})
