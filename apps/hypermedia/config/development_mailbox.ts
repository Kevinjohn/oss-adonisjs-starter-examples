import { randomUUID } from 'node:crypto'
import { lstat, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { InvalidArgumentsException, RuntimeException } from '@adonisjs/core/exceptions'
import { createMailNotifications, type AccountMailService } from '@kevinjohn/adonisjs-account-kit'

class DevelopmentMailbox implements AccountMailService {
  readonly #directory: string

  constructor(directory: string) {
    this.#directory = directory
  }

  async sendLater(callback: Parameters<AccountMailService['sendLater']>[0]) {
    const fields = { to: '', from: '', subject: '', text: '' }
    const message = {
      to(value: string) {
        fields.to = value
        return this
      },
      from(value: string) {
        fields.from = value
        return this
      },
      subject(value: string) {
        fields.subject = value
        return this
      },
      html() {
        return this
      },
      text(value: string) {
        fields.text = value
        return this
      },
    }
    callback(message)

    await mkdir(this.#directory, { recursive: true, mode: 0o700 })
    const directory = await lstat(this.#directory)
    if (!directory.isDirectory() || (directory.mode & 0o777) !== 0o700) {
      throw new RuntimeException('The development mailbox must be a private directory (mode 0700)')
    }

    const preview = [
      `To: ${fields.to}`,
      `From: ${fields.from}`,
      `Subject: ${fields.subject}`,
      '',
      fields.text,
    ].join('\n')
    await writeFile(join(this.#directory, `${randomUUID()}.txt`), preview, {
      flag: 'wx',
      mode: 0o600,
    })
  }
}

export function createDevelopmentNotifications(options: {
  directory: string
  brandName: string
  environment: 'development' | 'test' | 'production'
}) {
  if (options.environment === 'production') {
    throw new InvalidArgumentsException('Configure an email transport before running in production')
  }

  return createMailNotifications({
    brandName: options.brandName,
    from: 'account-kit@localhost',
    mail: new DevelopmentMailbox(options.directory),
  })
}
