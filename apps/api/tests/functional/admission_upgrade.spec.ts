import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'
import { truncateDatabase } from '#tests/helpers/database'
import OriginalAdmissions from '../../database/migrations/1791906378315_account_kit_admission_create_account_admissions.js'
import UpgradeAdmissions from '../../database/migrations/1810000004000_add_admission_approval_actor_kind.js'

test.group('Admission approval provenance upgrade', (group) => {
  group.each.setup(truncateDatabase)

  test('preserves pending rows, known user decisions and waiting operator bootstrap approvals', async ({
    assert,
  }) => {
    const actor = await User.create({ email: 'approver@example.test', password: 'UpgradePass123!' })
    const subject = await User.create({
      email: 'subject@example.test',
      password: 'UpgradePass123!',
    })
    const pending = await User.create({
      email: 'pending@example.test',
      password: 'UpgradePass123!',
    })
    const trx = await db.transaction()
    try {
      await trx.schema.dropTable('account_admissions')
      await new OriginalAdmissions(trx, 'original').execUp()
      const now = DateTime.utc().toJSDate()
      await trx.table('account_admissions').multiInsert([
        {
          user_id: subject.id,
          approval_status: 'approved',
          approval_actor_id: actor.id,
          approval_decided_at: now,
          created_at: now,
          updated_at: now,
        },
        { user_id: pending.id, requested_at: now, created_at: now, updated_at: now },
        {
          bootstrap_email: 'bootstrap@example.test',
          invitation_id: 77,
          approval_status: 'approved',
          approval_decided_at: now,
          created_at: now,
          updated_at: now,
        },
      ])
      const before = await trx.from('account_admissions').orderBy('id')
      await new UpgradeAdmissions(trx, 'upgrade').execUp()
      const after = await trx.from('account_admissions').orderBy('id')
      assert.deepEqual(
        after.map(({ approval_actor_kind, ...row }) => row),
        before
      )
      assert.deepEqual(
        after.map((row) => row.approval_actor_kind),
        ['user', null, 'operator']
      )
    } finally {
      await trx.rollback()
    }
  })

  test('refuses ambiguous legacy decisions before changing the schema or records', async ({
    assert,
  }) => {
    const subject = await User.create({
      email: 'ambiguous@example.test',
      password: 'UpgradePass123!',
    })
    const trx = await db.transaction()
    try {
      await trx.schema.dropTable('account_admissions')
      await new OriginalAdmissions(trx, 'original').execUp()
      const now = DateTime.utc().toJSDate()
      await trx.table('account_admissions').insert({
        user_id: subject.id,
        approval_status: 'approved',
        approval_actor_id: null,
        approval_decided_at: now,
        created_at: now,
        updated_at: now,
      })
      const before = await trx.from('account_admissions')
      await assert.rejects(
        () => new UpgradeAdmissions(trx, 'upgrade').execUp(),
        /Admission upgrade needs audited approval provenance/
      )
      assert.isFalse(await trx.schema.hasColumn('account_admissions', 'approval_actor_kind'))
      assert.deepEqual(await trx.from('account_admissions'), before)
    } finally {
      await trx.rollback()
    }
  })

  test('refuses invalid manual provenance and preserves audited values after correction', async ({
    assert,
  }) => {
    const operatorSubject = await User.create({
      email: 'operator@example.test',
      password: 'UpgradePass123!',
    })
    const deletedActorSubject = await User.create({
      email: 'deleted-actor@example.test',
      password: 'UpgradePass123!',
    })
    const trx = await db.transaction()
    try {
      await trx.schema.dropTable('account_admissions')
      await new OriginalAdmissions(trx, 'original').execUp()
      await trx.schema.alterTable('account_admissions', (table) => {
        table.string('approval_actor_kind', 8).nullable()
      })
      const now = DateTime.utc().toJSDate()
      await trx.table('account_admissions').multiInsert([
        {
          user_id: operatorSubject.id,
          approval_status: 'approved',
          approval_actor_kind: 'operator',
          approval_actor_id: null,
          approval_decided_at: now,
          created_at: now,
          updated_at: now,
        },
        {
          user_id: deletedActorSubject.id,
          approval_status: 'approved',
          approval_actor_kind: 'user',
          approval_actor_id: null,
          approval_decided_at: now,
          created_at: now,
          updated_at: now,
        },
      ])
      for (const invalidKind of ['oprator', 'USER']) {
        await trx
          .from('account_admissions')
          .where('user_id', operatorSubject.id)
          .update({ approval_actor_kind: invalidKind })
        const invalidRows = await trx.from('account_admissions').orderBy('id')
        await assert.rejects(
          () => new UpgradeAdmissions(trx, 'upgrade').execUp(),
          /Admission upgrade found invalid approval_actor_kind values/
        )
        assert.deepEqual(await trx.from('account_admissions').orderBy('id'), invalidRows)
      }
      await trx
        .from('account_admissions')
        .where('user_id', operatorSubject.id)
        .update({ approval_actor_kind: 'operator' })
      const before = await trx.from('account_admissions').orderBy('id')
      await new UpgradeAdmissions(trx, 'upgrade').execUp()
      assert.deepEqual(await trx.from('account_admissions').orderBy('id'), before)
    } finally {
      await trx.rollback()
    }
  })
})
