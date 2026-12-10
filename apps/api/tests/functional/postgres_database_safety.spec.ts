import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { test } from '@japa/runner'
import database from '@adonisjs/lucid/services/db'
import WidenReceiptKeys from '#database/migrations/1810000005000_widen_request_receipt_postgres_keys'
import env from '#start/env'
import { truncateDatabase } from '#tests/helpers/database'

const run = promisify(execFile)
const appRoot = fileURLToPath(new URL('../..', import.meta.url))

test('refuses PostgreSQL test startup when it names the ordinary database', async ({ assert }) => {
  const ordinaryDatabase = process.env.DB_DATABASE?.trim() || 'starter_examples_guard_test'
  const failure = await run(process.execPath, ['ace', 'migration:status'], {
    cwd: appRoot,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: '3333',
      HOST: '127.0.0.1',
      LOG_LEVEL: 'silent',
      APP_KEY: 'test-only-key-for-database-safety-guard',
      APP_URL: 'http://localhost:3333',
      DB_CONNECTION: 'postgres',
      DB_DATABASE: ordinaryDatabase,
      DB_TEST_DATABASE: ordinaryDatabase,
      SESSION_DRIVER: 'cookie',
      LIMITER_STORE: 'memory',
    },
  }).then(
    () => undefined,
    (error: unknown) => error as NodeJS.ErrnoException & { stderr?: string; stdout?: string }
  )

  if (!failure) throw new Error('The unsafe PostgreSQL test database was accepted')
  const output = `${failure.stdout ?? ''}${failure.stderr ?? ''}`
  assert.include(output, 'DB_TEST_DATABASE must differ from ordinary DB_DATABASE')
  assert.notInclude(output, 'ECONNREFUSED')
  assert.notInclude(output, 'relation')
})

test.group('PostgreSQL receipt key migration', (group) => {
  group.each.setup(truncateDatabase)

  test('keeps wide receipt columns through a rollback dry run', async ({ assert }) => {
    const client = database.connection()
    const widen = new WidenReceiptKeys(client, 'request_receipts', true)
    const wideningStatements = await widen.execUp()
    if (!Array.isArray(wideningStatements))
      throw new Error('The forward dry run did not return SQL')
    assert.include(wideningStatements.join(' '), 'TYPE text COLLATE')
    const rollback = new WidenReceiptKeys(client, 'request_receipts', true)
    const statements = await rollback.execDown()
    if (!Array.isArray(statements)) throw new Error('The rollback dry run did not return SQL')
    assert.include(statements.join(' '), 'TYPE varchar(255)')
    const { rows } = (await client.rawQuery(
      `SELECT data_type FROM information_schema.columns
     WHERE table_schema = current_schema()
       AND table_name = 'request_receipts' AND column_name = 'request_key'`
    )) as { rows: { data_type: string }[] }
    assert.equal(rows[0]?.data_type, 'text')
  }).skip(
    env.get('DB_CONNECTION', 'sqlite') !== 'postgres',
    'The receipt migration is PostgreSQL-only'
  )

  test('narrows and widens ordinary receipts without changing them', async ({ assert }) => {
    const transaction = await database.connection().transaction()
    const id = randomUUID()
    const now = new Date().toISOString()
    try {
      await transaction.table('request_receipts').insert({
        id,
        scope_id: 'scope',
        command_id: 'command',
        operation: 'operation',
        request_key: 'request',
        payload_hash: 'a'.repeat(64),
        state: 'pending',
        result: null,
        created_at: now,
        updated_at: now,
      })
      const getReceipt = () => transaction.from('request_receipts').where('id', id).firstOrFail()
      const original = await getReceipt()
      const columns = async () => {
        const { rows } = (await transaction.rawQuery(
          `SELECT data_type, character_maximum_length, collation_name FROM information_schema.columns
           WHERE table_schema = current_schema() AND table_name = 'request_receipts'
           AND column_name IN ('scope_id', 'command_id', 'operation', 'request_key')
           ORDER BY column_name`
        )) as { rows: Record<string, unknown>[] }
        assert.lengthOf(rows, 4)
        return rows
      }

      await new WidenReceiptKeys(transaction, 'request_receipts', false).execDown()
      for (const column of await columns()) {
        assert.deepEqual(column, {
          data_type: 'character varying',
          character_maximum_length: 255,
          collation_name: null,
        })
      }
      assert.deepEqual(await getReceipt(), original)

      await new WidenReceiptKeys(transaction, 'request_receipts', false).execUp()
      for (const column of await columns()) {
        assert.deepEqual(column, {
          data_type: 'text',
          character_maximum_length: null,
          collation_name: 'C',
        })
      }
      assert.deepEqual(await getReceipt(), original)
    } finally {
      await transaction.rollback()
    }
  }).skip(
    env.get('DB_CONNECTION', 'sqlite') !== 'postgres',
    'The receipt migration is PostgreSQL-only'
  )

  test('refuses to narrow a receipt key with excess trailing spaces', async ({ assert }) => {
    const client = database.connection()
    const transaction = await client.transaction()
    const id = randomUUID()
    const requestKey = `${'a'.repeat(255)} `
    const now = new Date().toISOString()
    try {
      await transaction.table('request_receipts').insert({
        id,
        scope_id: 'scope',
        command_id: 'command',
        operation: 'operation',
        request_key: requestKey,
        payload_hash: 'a'.repeat(64),
        state: 'pending',
        result: null,
        created_at: now,
        updated_at: now,
      })
      const rollback = await transaction.transaction()
      try {
        await assert.rejects(
          () => new WidenReceiptKeys(rollback, 'request_receipts', false).execDown(),
          /Request receipt keys exceed 255 characters/
        )
      } finally {
        await rollback.rollback()
      }
      const row = await transaction.from('request_receipts').where('id', id).firstOrFail()
      assert.equal(row.request_key, requestKey)
    } finally {
      await transaction.rollback()
    }
  }).skip(
    env.get('DB_CONNECTION', 'sqlite') !== 'postgres',
    'The receipt migration is PostgreSQL-only'
  )
})
