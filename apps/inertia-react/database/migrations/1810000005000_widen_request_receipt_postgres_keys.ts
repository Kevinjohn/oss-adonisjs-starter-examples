import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'request_receipts'

  async up() {
    if (this.db.dialect.name !== 'postgres') return

    this.schema.raw(`
      ALTER TABLE ${this.tableName}
        ALTER COLUMN scope_id TYPE text COLLATE pg_catalog."C",
        ALTER COLUMN command_id TYPE text COLLATE pg_catalog."C",
        ALTER COLUMN operation TYPE text COLLATE pg_catalog."C",
        ALTER COLUMN request_key TYPE text COLLATE pg_catalog."C"
    `)
  }

  async down() {
    if (this.db.dialect.name !== 'postgres') return

    // PostgreSQL can trim excess trailing spaces while assigning to varchar(255).
    this.schema.raw(`LOCK TABLE ${this.tableName} IN ACCESS EXCLUSIVE MODE`)
    this.schema.raw(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM ${this.tableName}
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
    this.schema.raw(`
      ALTER TABLE ${this.tableName}
        ALTER COLUMN scope_id TYPE varchar(255) COLLATE pg_catalog."default",
        ALTER COLUMN command_id TYPE varchar(255) COLLATE pg_catalog."default",
        ALTER COLUMN operation TYPE varchar(255) COLLATE pg_catalog."default",
        ALTER COLUMN request_key TYPE varchar(255) COLLATE pg_catalog."default"
    `)
  }
}
