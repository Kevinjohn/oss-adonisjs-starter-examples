import { test } from '@japa/runner'
import app from '@adonisjs/core/services/app'
import { PasswordConfirmations } from '@kevinjohn/adonisjs-confirm-action-with-password'
import config from '#config/password_confirmations'

test('password confirmations config boots and denies authorization by default', async ({
  assert,
}) => {
  assert.equal(config.windowMs, 5 * 60 * 1000)
  assert.equal(config.table, 'password_confirmations')
  assert.equal(config.usersTable, 'users')
  assert.isFunction(config.authorize)
  // The host policy ignores both arguments, so opaque placeholders exercise its fail-closed result.
  assert.equal(await config.authorize!(undefined as never, undefined as never), false)
  const service = await app.container.make('password_confirmations.manager')
  assert.instanceOf(service, PasswordConfirmations)
})
