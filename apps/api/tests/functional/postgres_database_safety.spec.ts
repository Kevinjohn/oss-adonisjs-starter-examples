import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { test } from '@japa/runner'

const run = promisify(execFile)
const appRoot = fileURLToPath(new URL('../..', import.meta.url))

test('refuses PostgreSQL test env when it names the ordinary database', async ({ assert }) => {
  const ordinaryDatabase = process.env.DB_DATABASE?.trim() || 'starter_examples_guard_test'
  const failure = await run(
      process.execPath,
      [
        '--import=@poppinss/ts-exec',
        '--input-type=module',
        '-e',
        "await import('#start/env')",
      ],
      {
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
      }
    ).then(
      () => undefined,
      (error: unknown) => error as NodeJS.ErrnoException & { stderr?: string; stdout?: string }
    )

  assert.isDefined(failure, 'The unsafe PostgreSQL test environment unexpectedly loaded')
  assert.include(
    `${failure.stdout ?? ''}${failure.stderr ?? ''}`,
    'DB_TEST_DATABASE must differ from ordinary DB_DATABASE'
  )
  assert.notInclude(`${failure.stdout ?? ''}${failure.stderr ?? ''}`, 'ECONNREFUSED')
  assert.notInclude(`${failure.stdout ?? ''}${failure.stderr ?? ''}`, 'relation')
})
