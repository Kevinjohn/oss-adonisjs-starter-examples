import database from '@adonisjs/lucid/services/db'

/** Clear only this app's named fault-injection DDL before any test mutates the reused database. */
export async function removeSoftDeleteFaultInjection() {
  if (database.connection().dialect.name === 'postgres') {
    await database.rawQuery(`
      DO $$
      BEGIN
        IF to_regclass('users') IS NOT NULL THEN
          EXECUTE 'DROP TRIGGER IF EXISTS reject_soft_delete_revision ON users';
        END IF;
        IF to_regprocedure('reject_soft_delete_revision()') IS NOT NULL THEN
          DROP FUNCTION reject_soft_delete_revision();
        END IF;
      END
      $$
    `)
    return
  }
  await database.rawQuery('DROP TRIGGER IF EXISTS reject_soft_delete_revision')
}
