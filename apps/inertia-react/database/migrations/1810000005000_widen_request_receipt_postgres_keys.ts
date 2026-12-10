import { BaseSchema } from '@adonisjs/lucid/schema'

const TABLE = 'request_receipts'
const KEY_COLUMNS = ['scope_id', 'command_id', 'operation', 'request_key'] as const
const POSTGRES_COLLATION = 'pg_catalog."C"'
const DEFAULT_COLLATION = '"default"'

export default class extends BaseSchema {
  protected tableName = TABLE

  async up() {
    if (this.db.dialect.name !== 'postgres') return

    for (const column of KEY_COLUMNS) {
      await this.db.rawQuery(
        `ALTER TABLE ?? ALTER COLUMN ?? TYPE text COLLATE ${POSTGRES_COLLATION}`,
        [this.tableName, column]
      )
    }
  }

  async down() {
    if (this.db.dialect.name !== 'postgres') return

    for (const column of KEY_COLUMNS) {
      // The regular assignment conversion must reject values longer than 255 characters.
      await this.db.rawQuery(
        `ALTER TABLE ?? ALTER COLUMN ?? TYPE varchar(255) COLLATE ${DEFAULT_COLLATION}`,
        [this.tableName, column]
      )
    }
  }
}
