import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { test } from '@japa/runner'
import app from '@adonisjs/core/services/app'
import { clearMailbox } from '#tests/helpers/mailbox'

test('clearing the test mailbox keeps development mail', async ({ assert, cleanup }) => {
  const development = app.tmpPath('mailbox')
  const message = app.tmpPath('mailbox', 'test-mailbox-sentinel.txt')
  await mkdir(development, { recursive: true })
  await writeFile(message, 'To: developer@example.test\n')
  cleanup(() => rm(message, { force: true }))

  await clearMailbox()

  assert.equal(await readFile(message, 'utf8'), 'To: developer@example.test\n')
})
