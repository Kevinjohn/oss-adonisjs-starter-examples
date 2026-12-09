import db from '@adonisjs/lucid/services/db'
import testUtils from '@adonisjs/core/services/test_utils'

/**
 * Starts each account journey from a migrated, empty database and returns the cleanup that restores
 * it.
 */
export async function setupAccountDatabase() {
  const cleanup = await testUtils.db().truncate()
  const reset = async () => {
    await cleanup()
    await db
      .table('account_transaction_lock')
      .insert({ id: 1, version: 0 })
      .onConflict('id')
      .ignore()
  }
  await reset()
  return reset
}
