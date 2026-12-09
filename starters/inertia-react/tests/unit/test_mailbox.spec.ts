import { lstatSync } from 'node:fs'
import { readFile, readdir, rm, rmdir, writeFile } from 'node:fs/promises'
import { test } from '@japa/runner'
import app from '@adonisjs/core/services/app'
import { createDevelopmentNotifications, preparePrivateMailbox } from '#config/development_mailbox'
import { clearMailbox, listMessagesTo } from '#tests/helpers/mailbox'

test('clearing the test mailbox keeps development mail', async ({ assert, cleanup }) => {
  const development = app.tmpPath('mailbox')
  const message = app.tmpPath('mailbox', 'test-mailbox-sentinel.txt')
  const existed = lstatSync(development, { throwIfNoEntry: false }) !== undefined
  let written = false
  const restoreDevelopmentMailbox = async () => {
    if (written) {
      await rm(message)
      written = false
    }
    if (!existed && lstatSync(development, { throwIfNoEntry: false })) {
      await rmdir(development)
    }
  }
  cleanup(restoreDevelopmentMailbox)
  if (!existed) await preparePrivateMailbox(development)
  await writeFile(message, 'To: developer@example.test\n', { flag: 'wx', mode: 0o600 })
  written = true

  await clearMailbox()

  assert.equal(await readFile(message, 'utf8'), 'To: developer@example.test\n')
  await restoreDevelopmentMailbox()
  if (existed) {
    assert.isTrue(lstatSync(development)?.isDirectory())
    return
  }
  assert.isUndefined(lstatSync(development, { throwIfNoEntry: false }))

  const notifications = createDevelopmentNotifications({
    directory: development,
    brandName: 'Starter',
    environment: 'development',
  })
  await notifications.passwordResetProvision(
    {
      id: 1,
      email: 'developer@example.test',
      unverifiedEmail: null,
      hasPassword: true,
      emailVerifiedAt: null,
    },
    'http://localhost:3333/reset-password/test-mailbox-proof'
  )
  const previews = await readdir(development)
  assert.lengthOf(previews, 1)
  const preview = app.tmpPath('mailbox', previews[0])
  cleanup(() => rm(preview, { force: true }))
  assert.include(await readFile(preview, 'utf8'), 'test-mailbox-proof')
  await rm(preview)
}).timeout(process.platform === 'win32' ? 30_000 : 2000)

test('a test mailbox never written to holds no messages', async ({ assert }) => {
  await clearMailbox()
  assert.deepEqual(await listMessagesTo('nobody@example.test'), [])
})

test('a test mailbox that cannot be read fails the test', async ({ assert, cleanup }) => {
  // A file where the mailbox folder belongs makes reading it fail with ENOTDIR.
  await clearMailbox()
  await writeFile(app.tmpPath('mailbox-test'), 'not a folder')
  cleanup(() => clearMailbox())

  await assert.rejects(() => listMessagesTo('nobody@example.test'), /ENOTDIR/)
})
