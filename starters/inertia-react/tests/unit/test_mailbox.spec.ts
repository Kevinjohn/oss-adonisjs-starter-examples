import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { test } from '@japa/runner'
import app from '@adonisjs/core/services/app'
import { clearMailbox, listMessagesTo } from '#tests/helpers/mailbox'

test('clearing the test mailbox keeps development mail', async ({ assert, cleanup }) => {
  const development = app.tmpPath('mailbox')
  const message = app.tmpPath('mailbox', 'test-mailbox-sentinel.txt')
  await mkdir(development, { recursive: true })
  await writeFile(message, 'To: developer@example.test\n')
  cleanup(() => rm(message, { force: true }))

  await clearMailbox()

  assert.equal(await readFile(message, 'utf8'), 'To: developer@example.test\n')
})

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
