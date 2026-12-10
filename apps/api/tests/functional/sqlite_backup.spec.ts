import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setImmediate } from 'node:timers/promises'
import { promisify } from 'node:util'
import { test } from '@japa/runner'
import ace from '@adonisjs/core/services/ace'
import { BackupArchive, errors } from '@kevinjohn/adonisjs-sqlite-backup'
import User from '#models/user'
import env from '#start/env'
import { truncateDatabase } from '#tests/helpers/database'

test.group('SQLite backup', (group) => {
  group.each.setup(truncateDatabase)

  test('does not register SQLite backup commands for PostgreSQL', async ({ assert, cleanup }) => {
    const directory = await mkdtemp(join(tmpdir(), 'api-disabled-sqlite-backup-'))
    cleanup(() => rm(directory, { recursive: true, force: true }))
    await assert.rejects(
      () => ace.exec('db:backup', ['list', '--directory', directory]),
      /Command "db:backup" is not defined/
    )
  }).skip(env.get('DB_CONNECTION', 'sqlite') !== 'postgres', 'The app uses SQLite backup tools')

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
  }).skip(
    env.get('DB_CONNECTION', 'sqlite') !== 'sqlite',
    'The backup command uses a SQLite database'
  )
})
