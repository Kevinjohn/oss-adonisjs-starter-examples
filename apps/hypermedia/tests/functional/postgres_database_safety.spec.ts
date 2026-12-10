import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { test } from '@japa/runner'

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
