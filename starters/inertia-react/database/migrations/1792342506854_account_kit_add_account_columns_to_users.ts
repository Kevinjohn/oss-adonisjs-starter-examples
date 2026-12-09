import { BaseSchema } from '@adonisjs/lucid/schema'

/** Updates the `users` table. */
export default class extends BaseSchema {
  protected tableName = 'users'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.timestamp('email_verified_at', { useTz: true, precision: 3 }).nullable()
      table.string('unverified_email', 254).nullable()
      // Milliseconds: two credential changes within one second must give different revisions.
      table.timestamp('credentials_changed_at', { useTz: true, precision: 3 }).nullable()
    })
    if (this.db.dialect.name === 'better-sqlite3') {
      this.defer(async (db) => {
        await db
          .rawQuery('ALTER TABLE ?? ALTER COLUMN password DROP NOT NULL', [this.tableName])
          .exec()
      })
    } else {
      this.schema.alterTable(this.tableName, (table) => {
        table.string('password').nullable().alter()
      })
    }
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('credentials_changed_at')
      table.dropColumn('unverified_email')
      table.dropColumn('email_verified_at')
    })
  }
}
