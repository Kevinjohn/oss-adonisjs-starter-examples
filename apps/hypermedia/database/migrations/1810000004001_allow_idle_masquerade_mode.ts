import { createHash } from 'node:crypto'
import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'masquerade_modes'

  async up() {
    this.defer(async (db) => {
      await db
        .rawQuery('ALTER TABLE ?? ALTER COLUMN ?? DROP NOT NULL', [this.tableName, 'mode_id'])
        .exec()
      await db.schema.alterTable(this.tableName, (table) => {
        table.string('ended_mode_fingerprint', 64).nullable()
      })
      // Preserve the retired mode's fingerprint and the existing revision/context nonce.
      const idleRows = await db.from(this.tableName).where('state', 'idle')
      for (const row of idleRows) {
        const fingerprint = createHash('sha256').update(row.mode_id).digest('hex')
        await db
          .from(this.tableName)
          .where('authority_namespace', row.authority_namespace)
          .where('actor_id', row.actor_id)
          .where('actor_incarnation', row.actor_incarnation)
          .update({ mode_id: null, ended_mode_fingerprint: fingerprint })
      }
    })
  }

  async down() {
    this.defer(async (db) => {
      if (await db.from(this.tableName).whereNull('mode_id').first())
        throw new Error(
          'Cannot restore NOT NULL mode_id while idle rows exist; restore a pre-upgrade backup before downgrading.'
        )
      await db
        .rawQuery('ALTER TABLE ?? ALTER COLUMN ?? SET NOT NULL', [this.tableName, 'mode_id'])
        .exec()
      await db.schema.alterTable(this.tableName, (table) => {
        table.dropColumn('ended_mode_fingerprint')
      })
    })
  }
}
