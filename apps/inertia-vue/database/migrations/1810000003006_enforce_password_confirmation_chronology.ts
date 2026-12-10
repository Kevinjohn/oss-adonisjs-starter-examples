import { BaseSchema } from '@adonisjs/lucid/schema'

const checks = {
  expiration: 'expires_at > verified_at',
  issuance: 'issued_at >= verified_at',
  consumption: 'consumed_at IS NULL OR consumed_at >= verified_at',
}

export default class extends BaseSchema {
  protected tableName = 'password_confirmations'

  async up() {
    if (this.db.dialect.name === 'postgres') {
      this.schema.alterTable(this.tableName, (table) => {
        for (const [name, expression] of Object.entries(checks)) {
          table.check(expression, [], `password_confirmation_chronology_${name}`)
        }
      })
      return
    }

    // SQLite cannot add table CHECKs in place. Triggers preserve foreign keys and existing rows.
    const valid = Object.values(checks)
      .map((expression) => `(${expression})`)
      .join(' AND ')
    this.defer(async (db) => {
      if (await db.from(this.tableName).whereRaw(`NOT (${valid})`).first()) {
        throw new Error('Existing rows violate password confirmation chronology')
      }
    })
    const triggerCheck = valid.replace(/\b(expires|verified|issued|consumed)_at\b/g, 'NEW.$&')
    for (const event of ['INSERT', 'UPDATE']) {
      this.schema.raw(`
        CREATE TRIGGER password_confirmation_chronology_${event.toLowerCase()}
        BEFORE ${event} ON ${this.tableName}
        WHEN NOT (${triggerCheck})
        BEGIN
          SELECT RAISE(ABORT, 'password_confirmation_chronology');
        END
      `)
    }
  }

  async down() {
    if (this.db.dialect.name === 'postgres') {
      this.schema.alterTable(this.tableName, (table) => {
        table.dropChecks(
          Object.keys(checks).map((name) => `password_confirmation_chronology_${name}`)
        )
      })
      return
    }
    for (const event of ['insert', 'update']) {
      this.schema.raw(`DROP TRIGGER password_confirmation_chronology_${event}`)
    }
  }
}
