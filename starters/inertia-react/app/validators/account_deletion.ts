import vine from '@vinejs/vine'

/** Reads the optional browser headers used to choose the last-owner refusal response. */
export const accountDeletionHeadersValidator = vine.create({
  headers: vine.object({
    'x-inertia': vine.string().optional(),
    'accept': vine.string().optional(),
  }),
})
