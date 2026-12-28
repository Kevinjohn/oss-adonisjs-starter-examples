import { execFile } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative, resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setImmediate } from 'node:timers/promises'
import { promisify } from 'node:util'
import { test } from '@japa/runner'
import ace from '@adonisjs/core/services/ace'
import app from '@adonisjs/core/services/app'
import { BackupArchive, errors } from '@kevinjohn/adonisjs-sqlite-backup'
import User from '#models/user'
import env from '#start/env'
import { truncateDatabase } from '#tests/helpers/database'

test.group('SQLite backup', (group) => {
  group.each.setup(truncateDatabase)

  test('binds the backup service only for a SQLite app', ({ assert }) => {
    assert.equal(
      app.container.hasBinding('sqlite.backup'),
      env.get('DB_CONNECTION', 'sqlite') === 'sqlite'
    )
  })

  if (env.get('DB_CONNECTION', 'sqlite') === 'postgres') {
    test('does not register SQLite backup commands for PostgreSQL', async ({ assert, cleanup }) => {
      const directory = await mkdtemp(join(tmpdir(), 'api-disabled-sqlite-backup-'))
      cleanup(() => rm(directory, { recursive: true, force: true }))
      await assert.rejects(
        () => ace.exec('db:backup', ['list', '--directory', directory]),
        /Command "db:backup" is not defined/
      )
    })
  }

  if (env.get('DB_CONNECTION', 'sqlite') === 'sqlite') {
    test('verifies a backup and reads the original account from a staged restore', async ({
      assert,
      cleanup,
    }) => {
      const scratch = await mkdtemp(join(tmpdir(), 'api-sqlite-backup-'))
      cleanup(() => rm(scratch, { recursive: true, force: true }))
      const target = join(scratch, 'recovered.sqlite3')
      const directory = join(scratch, 'backups')
      const backup = (...args: string[]) =>
        promisify(execFile)(process.execPath, ['ace', 'db:backup', ...args], {
          env: {
            ...process.env,
            NODE_ENV: 'test',
            DB_CONNECTION: 'sqlite',
            SQLITE_BACKUP_DIRECTORY: directory,
          },
        })

      const user = await User.create({ email: 'diana@example.test', password: 'password123' })
      await backup('create')
      user.email = 'updated.diana@example.test'
      await user.save()
      const verified = await backup('verify')
      assert.match(verified.stdout, /Bundle .* verified/)
      await backup('restore-prepare', '--target', target)

      const staged = new DatabaseSync(target, { readOnly: true })
      try {
        const row = staged.prepare('SELECT email FROM users WHERE id = ?').get(user.id)
        assert.equal(row?.email, 'diana@example.test')
      } finally {
        staged.close()
      }
      const liveUser = await User.findOrFail(user.id)
      assert.equal(liveUser.email, 'updated.diana@example.test')

      const archive = new BackupArchive(directory)
      const [{ name: older }] = archive.list()
      await backup('create')
      const [, { name: newer }] = archive.list()

      const pruning = archive.pruneCooperatively({ keep: 1 })
      const [pruned] = await Promise.all([
        pruning,
        setImmediate().then(() => {
          assert.deepEqual(
            archive.list().map(({ name }) => name),
            [older, newer]
          )
          assert.throws(() => archive.acquireLock().release(), errors.E_BACKUP_LOCKED)
        }),
      ])
      assert.deepEqual(pruned, { removed: [older], abandoned: [], failed: [] })
      assert.deepEqual(
        archive.list().map(({ name }) => name),
        [newer]
      )
      assert.equal(archive.verify(newer).name, newer)
      archive.acquireLock().release()
    })
  }
})

test('Ace setup resolves only the backup dialect selector', async ({ assert, cleanup }) => {
  const root = app.makePath('')
  const fixture = await mkdtemp(join(tmpdir(), 'api-backup-profile-'))
  cleanup(() => rm(fixture, { recursive: true, force: true }))
  await cp(root, fixture, {
    recursive: true,
    filter: (path) =>
      !['node_modules', 'tmp', 'build'].includes(relative(root, path).split(sep)[0]),
  })
  await symlink(resolve(root, 'node_modules'), join(fixture, 'node_modules'), 'junction')

  const childEnv = { ...process.env }
  delete childEnv.DB_CONNECTION
  delete childEnv.NODE_ENV
  delete childEnv.ENV_PATH
  delete childEnv.APP_KEY
  const run = async (args: string[], overrides = {}) =>
    promisify(execFile)(process.execPath, ['ace', ...args], {
      cwd: fixture,
      env: { ...childEnv, ...overrides },
    }).catch((error: NodeJS.ErrnoException & { stdout?: string; stderr?: string }) => {
      throw new Error([error.message, error.stdout, error.stderr].filter(Boolean).join('\n'), {
        cause: error,
      })
    })

  await writeFile(join(fixture, '.env'), 'APP_KEY=\nPAYMENT_TOKEN=file:missing-at-setup.txt\n')
  const defaultList = await run(['list'])
  assert.include(defaultList.stdout, 'db:backup')
  await run(['generate:key', '--force'])

  // A local selector outranks the base file and resolves its dependency without reading the token.
  await writeFile(join(fixture, '.env'), 'DB_CONNECTION=sqlite\n')
  await writeFile(join(fixture, 'driver.txt'), 'postgres')
  await writeFile(
    join(fixture, '.env.local'),
    'DB_CONNECTION=file:${BACKUP_DIALECT_FILE}\nBACKUP_DIALECT_FILE=driver.txt\nPAYMENT_TOKEN=file:missing-at-setup.txt\n'
  )
  const localList = await run(['list'])
  assert.notInclude(localList.stdout, 'db:backup')
  const shellList = await run(['list'], { DB_CONNECTION: 'sqlite' })
  assert.include(shellList.stdout, 'db:backup')

  const commands = join(fixture, 'commands')
  await mkdir(commands, { recursive: true })
  await writeFile(
    join(commands, 'probe_database.ts'),
    `
    import { BaseCommand } from '@adonisjs/core/ace'
    import app from '@adonisjs/core/services/app'
    export default class extends BaseCommand {
      static commandName = 'probe:database'
      static options = { startApp: true }
      async run() {
        const { default: db } = await import('@adonisjs/lucid/services/db')
        console.log('DATABASE:', db.connection().dialect.name)
        console.log('BACKUP:', app.container.hasBinding('sqlite.backup'))
      }
    }
  `
  )

  // Boot can read the remaining environment once deployment inputs are available.
  await writeFile(join(fixture, '.env.local'), 'DB_CONNECTION=file:driver.txt\n')
  const example = await readFile(join(fixture, '.env.example'), 'utf8')
  const fixtureEnv = example.replace(
    'APP_KEY=',
    'APP_KEY=test-backup-profile-key-for-local-fixture-only'
  )
  for (const [base, local, dialect] of [
    ['sqlite', 'postgres', 'postgres'],
    ['postgres', 'sqlite', 'better-sqlite3'],
  ]) {
    await writeFile(
      join(fixture, '.env'),
      fixtureEnv.replace('DB_CONNECTION=sqlite', `DB_CONNECTION=${base}`)
    )
    await writeFile(join(fixture, 'driver.txt'), local)
    const listed = await run(['list'])
    const booted = await run(['probe:database'])
    assert.equal(listed.stdout.includes('db:backup'), local === 'sqlite')
    assert.include(booted.stdout, `DATABASE: ${dialect}`)
    assert.include(booted.stdout, `BACKUP: ${local === 'sqlite'}`)
  }
})
