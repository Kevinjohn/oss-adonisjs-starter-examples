import vine, { SimpleMessagesProvider } from '@vinejs/vine'

export const cancelEmailChangeValidator = vine.create({
  cancelCurrentPassword: vine.string(),
})
cancelEmailChangeValidator.messagesProvider = new SimpleMessagesProvider({
  'cancelCurrentPassword.required': 'Enter your current password.',
})
