import { readdir, readFile, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import app from '@adonisjs/core/services/app'

/** The test mailbox configured in `config/account_kit.ts`. */
const mailbox = () => app.tmpPath('mailbox-test')

/** Removes every message from the test mailbox. */
export async function clearMailbox() {
  await rm(mailbox(), { recursive: true, force: true })
}

/** Lists the messages the test mailbox holds for `email`, newest first. */
export async function listMessagesTo(email: string) {
  const names = await readdir(mailbox()).catch((error: NodeJS.ErrnoException) => {
    // A mailbox never written to holds no messages; any other failure is a broken setup.
    if (error.code === 'ENOENT') return []
    throw error
  })
  const messages = await Promise.all(
    names.map(async (name) => {
      const path = join(mailbox(), name)
      const { mtimeMs } = await stat(path)
      return { text: await readFile(path, 'utf8'), written: mtimeMs }
    })
  )
  return messages
    .filter(({ text }) => text.startsWith(`To: ${email}\n`))
    .sort((first, second) => second.written - first.written)
    .map(({ text }) => text)
}

/** Returns the link in the newest message the test mailbox holds for `email`. */
export async function requireLinkSentTo(email: string) {
  const [newest] = await listMessagesTo(email)
  const link = newest?.match(/https?:\/\/\S+/)?.[0]
  if (!link) throw new Error(`No link was sent to ${email}`)
  return link
}
