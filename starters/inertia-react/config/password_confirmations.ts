import { defineConfig } from '@kevinjohn/adonisjs-confirm-action-with-password'

/** Refuses password confirmation requests until an operation is authorized. */
export default defineConfig({
  window: '5m',
  table: 'password_confirmations',
  usersTable: 'users',
  /**
   * Allow each operation your application asks the account to confirm, scoped to the account
   * that confirms it. Nothing is allowed until you add one.
   */
  authorize: async () => false,
})
