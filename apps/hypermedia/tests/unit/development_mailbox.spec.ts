import { chmod, lstat, mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from '@japa/runner'
import { createDevelopmentNotifications } from '#config/development_mailbox'

test.group('development mailbox', () => {
  const account = {
    id: 1,
    email: 'preview@example.test',
    unverifiedEmail: null,
    hasPassword: true,
    emailVerifiedAt: null,
  }
  const actionUrl = 'http://localhost:3333/reset-password/local-proof'

  test('stores each rendered proof in its own private preview', async ({ assert, cleanup }) => {
    const root = await mkdtemp(join(tmpdir(), 'starter-mailbox-'))
    cleanup(() => rm(root, { recursive: true, force: true }))
    const directory = join(root, 'mailbox')
    const notifications = createDevelopmentNotifications({
      directory,
      brandName: 'Starter',
      environment: 'development',
    })

    await notifications.passwordResetProvision(account, actionUrl)
    await notifications.passwordResetProvision(account, `${actionUrl}-next`)

    const directoryStats = await lstat(directory)
    assert.equal(directoryStats.mode & 0o777, 0o700)
    const previews = await readdir(directory)
    assert.lengthOf(previews, 2)
    const contents = await Promise.all(
      previews.map(async (filename) => {
        const path = join(directory, filename)
        assert.match(filename, /^[a-f0-9-]+\.txt$/)
        const fileStats = await lstat(path)
        assert.equal(fileStats.mode & 0o777, 0o600)
        return readFile(path, 'utf8')
      })
    )
    for (const text of contents) {
      assert.include(text, 'To: preview@example.test')
      assert.match(text, /Subject: .*password/i)
    }
    assert.sameMembers(
      contents.map((text) => /http:\/\/localhost:3333\/reset-password\/[\w-]+/.exec(text)?.[0]),
      [actionUrl, `${actionUrl}-next`]
    )
  })

  test('refuses to write into a mailbox directory with broad permissions', async ({
    assert,
    cleanup,
  }) => {
    const root = await mkdtemp(join(tmpdir(), 'starter-mailbox-'))
    cleanup(() => rm(root, { recursive: true, force: true }))
    const directory = join(root, 'mailbox')
    await mkdir(directory)
    await chmod(directory, 0o755)
    const notifications = createDevelopmentNotifications({
      directory,
      brandName: 'Starter',
      environment: 'development',
    })

    await assert.rejects(
      () => notifications.passwordResetProvision(account, actionUrl),
      'The development mailbox must be a private directory (mode 0700)'
    )
    assert.isEmpty(await readdir(directory))
  })

  test('refuses to configure development email in production', ({ assert }) => {
    assert.throws(
      () =>
        createDevelopmentNotifications({
          directory: join(tmpdir(), 'unused-development-mailbox'),
          brandName: 'Starter',
          environment: 'production',
        }),
      'Configure an email transport before running in production'
    )
  })
})
