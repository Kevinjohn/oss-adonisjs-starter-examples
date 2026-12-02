import { createHash, randomUUID } from 'node:crypto'
import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import { truncateDatabase } from '#tests/helpers/database'
import OriginalModes from '../../database/migrations/1800000001003_create_masquerade_modes_table.js'
import UpgradeModes from '../../database/migrations/1810000004001_allow_idle_masquerade_mode.js'

test.group('Masquerade idle mode upgrade', (group) => {
  group.each.setup(truncateDatabase)

  test('upgrades an empty initial mode store without inventing a retired mode', async ({
    assert,
  }) => {
    const trx = await db.transaction()
    try {
      await trx.schema.dropTable('masquerade_modes')
      await new OriginalModes(trx, 'original').execUp()
      await new UpgradeModes(trx, 'upgrade').execUp()
      const rows = await trx.from('masquerade_modes').select('mode_id', 'ended_mode_fingerprint')
      assert.lengthOf(rows, 0)
    } finally {
      await trx.rollback()
    }
  })

  test('clears only retired idle mode IDs and preserves active modes and context revisions', async ({
    assert,
  }) => {
    const trx = await db.transaction()
    try {
      await trx.schema.dropTable('masquerade_modes')
      await new OriginalModes(trx, 'original').execUp()
      const base = {
        authority_namespace: 'starter',
        actor_incarnation: '1',
        revision: 3,
        revision_nonce: 'a'.repeat(32),
        last_transition_id: randomUUID(),
        updated_at: new Date().toISOString(),
      }
      await trx.table('masquerade_modes').multiInsert([
        { ...base, actor_id: 'idle', state: 'idle', mode_id: randomUUID() },
        {
          ...base,
          actor_id: 'active',
          state: 'active',
          access: 'view',
          mode_id: randomUUID(),
          target_id: '2',
          target_incarnation: '2',
          actor_stamp_hash: 'b'.repeat(64),
          target_stamp_hash: 'c'.repeat(64),
          started_at: base.updated_at,
          expires_at: new Date(Date.now() + 60_000).toISOString(),
        },
      ])
      const before = await trx.from('masquerade_modes').orderBy('actor_id')
      await new UpgradeModes(trx, 'upgrade').execUp()
      const after = await trx.from('masquerade_modes').orderBy('actor_id')
      assert.deepEqual(
        after,
        before.map((row) =>
          row.state === 'idle'
            ? {
                ...row,
                mode_id: null,
                ended_mode_fingerprint: createHash('sha256').update(row.mode_id).digest('hex'),
              }
            : { ...row, ended_mode_fingerprint: null }
        )
      )
      await assert.rejects(
        () => new UpgradeModes(trx, 'downgrade').execDown(),
        /restore a pre-upgrade backup/
      )
      assert.deepEqual(await trx.from('masquerade_modes').orderBy('actor_id'), after)
    } finally {
      await trx.rollback()
    }
  })
})
