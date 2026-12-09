import vine, { SimpleMessagesProvider } from '@vinejs/vine'

/** Validates the current password that cancels a pending email change. */
export const cancelEmailChangeValidator = vine.create({
  cancelCurrentPassword: vine.string(),
})
cancelEmailChangeValidator.messagesProvider = new SimpleMessagesProvider({
  'cancelCurrentPassword.required': 'Enter your current password.',
})
