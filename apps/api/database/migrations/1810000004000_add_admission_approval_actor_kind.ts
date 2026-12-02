import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'account_admissions'

  async up() {
    this.defer(async (db) => {
      const hasKind = await db.schema.hasColumn(this.tableName, 'approval_actor_kind')
      if (hasKind) {
        const kinds = await db
          .from(this.tableName)
          .distinct('approval_actor_kind')
          .whereNotNull('approval_actor_kind')
        if (
          kinds.some(
            (row) => row.approval_actor_kind !== 'user' && row.approval_actor_kind !== 'operator'
          )
        )
          throw new Error(
            "Admission upgrade found invalid approval_actor_kind values. Correct each value to exactly 'user' or 'operator' using the audit history, then retry."
          )
      }
      const ambiguous = db
        .from(this.tableName)
        .select('id')
        .whereNotNull('user_id')
        .whereNotNull('approval_status')
        .whereNull('approval_actor_id')
      if (hasKind) ambiguous.whereNull('approval_actor_kind')
      if (await ambiguous.first())
        throw new Error(
          'Admission upgrade needs audited approval provenance. Before retrying, add a nullable ' +
            'varchar(8) approval_actor_kind column to account_admissions if absent, then set ' +
            "it to 'user' or 'operator' for decisions with a null approval_actor_id using your " +
            'audit history. A null approver alone cannot distinguish an operator from a deleted user.'
        )

      if (!hasKind)
        await db.schema.alterTable(this.tableName, (table) => {
          table.string('approval_actor_kind', 8).nullable()
        })
      await db
        .from(this.tableName)
        .whereNull('approval_actor_kind')
        .whereNotNull('approval_status')
        .whereNotNull('approval_actor_id')
        .update({ approval_actor_kind: 'user' })
      // A waiting bootstrap approval is issued by the trusted operator, before its user exists.
      await db
        .from(this.tableName)
        .whereNull('approval_actor_kind')
        .whereNull('user_id')
        .whereNotNull('bootstrap_email')
        .where('approval_status', 'approved')
        .update({ approval_actor_kind: 'operator' })
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('approval_actor_kind')
    })
  }
}
