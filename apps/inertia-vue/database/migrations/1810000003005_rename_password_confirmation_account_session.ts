import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'password_confirmations'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.renameColumn('sign_in_id', 'account_session_id')
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.renameColumn('account_session_id', 'sign_in_id')
    })
  }
}
