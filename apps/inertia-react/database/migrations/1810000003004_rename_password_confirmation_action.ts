import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'password_confirmations'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.renameColumn('action', 'operation')
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.renameColumn('operation', 'action')
    })
  }
}
