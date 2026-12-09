import { BaseSchema } from '@adonisjs/lucid/schema'

/** Creates the Account Kit social identities table. */
export default class extends BaseSchema {
  protected tableName = 'social_identities'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id')
      table
        .integer('user_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE')
      table.string('provider', 64).notNullable()
      const providerUserId = table.string('provider_user_id', 255).notNullable()
      if (['mysql', 'mysql2'].includes(this.db.dialect.name)) {
        providerUserId.collate('utf8mb4_0900_bin')
      }
      table.string('email', 254).nullable()
      table.boolean('email_verified').notNullable().defaultTo(false)
      table.string('name', 255).nullable()
      table.string('nickname', 255).nullable()
      table.string('avatar_url', 2048).nullable()
      table.json('meta').nullable()
      table.timestamp('created_at', { useTz: true, precision: 3 }).notNullable()
      table.timestamp('updated_at', { useTz: true, precision: 3 }).notNullable()
      table.timestamp('confirmed_at', { useTz: true, precision: 3 }).nullable()
      table.unique(['provider', 'provider_user_id'])
      table.index(['user_id'])
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
