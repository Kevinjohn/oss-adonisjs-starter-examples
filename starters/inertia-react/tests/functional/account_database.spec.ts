import { test } from '@japa/runner'
import { UserFactory } from '#database/factories/user_factory'
import { setupAccountDatabase } from '#tests/helpers/account_database'

test('account test cleanup clears users and restores the transaction lock', async ({
  db,
  cleanup,
}) => {
  const reset = await setupAccountDatabase()
  cleanup(reset)
  const account = await UserFactory.create()

  await reset()

  await db.assertMissing('users', { id: account.id })
  await db.assertHas('account_transaction_lock', { id: 1, version: 0 })
})
