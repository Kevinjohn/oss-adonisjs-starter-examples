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
      this.schema.raw(`ALTER TABLE ?? ALTER COLUMN ?? TYPE text COLLATE ${POSTGRES_COLLATION}`, [
        this.tableName,
        column,
      ])
    }
  }

  async down() {
    if (this.db.dialect.name !== 'postgres') return

    // PostgreSQL can trim excess trailing spaces while assigning to varchar(255).
    this.schema.raw('LOCK TABLE ?? IN ACCESS EXCLUSIVE MODE', [this.tableName])
    this.schema.raw(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM request_receipts
          WHERE greatest(
            char_length(scope_id),
            char_length(command_id),
            char_length(operation),
            char_length(request_key)
          ) > 255
        ) THEN
          RAISE EXCEPTION 'Request receipt keys exceed 255 characters';
        END IF;
      END
      $$
    `)
    for (const column of KEY_COLUMNS) {
      this.schema.raw(
        `ALTER TABLE ?? ALTER COLUMN ?? TYPE varchar(255) COLLATE ${DEFAULT_COLLATION}`,
        [this.tableName, column]
      )
    }
  }
}
