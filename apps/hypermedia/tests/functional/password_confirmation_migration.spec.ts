import { execFile } from 'node:child_process'
import { cp, mkdir, mkdtemp, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { promisify, stripVTControlCharacters } from 'node:util'
import app from '@adonisjs/core/services/app'
import { test } from '@japa/runner'

test('SQLite chronology migration plans both triggers and refuses invalid existing rows', async ({
  assert,
  cleanup,
}) => {
  const root = app.makePath('')
  const fixture = await mkdtemp(join(tmpdir(), 'confirmation-migration-'))
  cleanup(() => rm(fixture, { recursive: true, force: true }))
  await cp(root, fixture, {
    recursive: true,
    filter: (path) =>
      !['node_modules', 'tmp', 'build'].includes(relative(root, path).split(sep)[0]),
  })
  await symlink(app.makePath('node_modules'), join(fixture, 'node_modules'), 'junction')
  await mkdir(join(fixture, 'tmp'))
  const run = async (...args: string[]) =>
    promisify(execFile)(process.execPath, ['ace', 'migration:run', ...args], {
      cwd: fixture,
      env: {
        ...process.env,
        NODE_ENV: 'development',
        DB_CONNECTION: 'sqlite',
        SESSION_DRIVER: 'database',
        APP_KEY: 'test-sqlite-chronology-key-for-local-fixture-only',
      },
    }).catch((error: NodeJS.ErrnoException & { stdout?: string; stderr?: string }) => {
      throw new Error([error.message, error.stdout, error.stderr].filter(Boolean).join('\n'), {
        cause: error,
      })
    })

  const dryRun = await run('--dry-run')
  assert.include(
    stripVTControlCharacters(dryRun.stdout),
    'CREATE TRIGGER password_confirmation_chronology_insert'
  )
  assert.include(
    stripVTControlCharacters(dryRun.stdout),
    'CREATE TRIGGER password_confirmation_chronology_update'
  )

  await run('--force')
  const database = new DatabaseSync(join(fixture, 'tmp/db.sqlite3'), {
    enableForeignKeyConstraints: false,
  })
  cleanup(() => database.close())
  database.exec(`
    DROP TRIGGER password_confirmation_chronology_insert;
    DROP TRIGGER password_confirmation_chronology_update;
    DELETE FROM adonis_schema WHERE name LIKE '%enforce_password_confirmation_chronology';
    INSERT INTO password_confirmations (
      id, user_id, account_session_id, operation, scope, intent_hash, verified_at, issued_at, expires_at
    ) VALUES ('old-confirmation', 1, 1, 'save', 'scope', 'intent', 2, 2, 1);
  `)

  await assert.rejects(
    () => run('--force'),
    /Existing rows violate password confirmation chronology/
  )
  const invalid = database
    .prepare("SELECT id FROM password_confirmations WHERE id = 'old-confirmation'")
    .get()
  assert.equal(invalid?.id, 'old-confirmation')
  const trigger = database
    .prepare("SELECT name FROM sqlite_schema WHERE name LIKE 'password_confirmation_chronology_%'")
    .get()
  assert.isUndefined(trigger)
})
