import vine from '@vinejs/vine'

export const restoreUserValidator = vine.create({
  params: vine.object({ id: vine.number() }),
})
