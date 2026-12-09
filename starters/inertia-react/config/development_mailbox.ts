import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { lstat, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { InvalidArgumentsException, RuntimeException } from '@adonisjs/core/exceptions'
import { createMailNotifications, type AccountMailService } from '@kevinjohn/adonisjs-account-kit'

// Windows PowerShell uses .NET Framework's directory-creation overload to set the DACL at creation.
const windowsMailboxScript = `
$ErrorActionPreference = 'Stop'
$path = $env:STARTER_MAILBOX_DIRECTORY
$user = [Security.Principal.WindowsIdentity]::GetCurrent().User
$rights = [Security.AccessControl.FileSystemRights]::FullControl
$inherit = [Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit'
$propagation = [Security.AccessControl.PropagationFlags]::None
$allow = [Security.AccessControl.AccessControlType]::Allow
$security = [Security.AccessControl.DirectorySecurity]::new()
$security.SetOwner($user)
$security.SetAccessRuleProtection($true, $false)
$security.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
  $user, $rights, $inherit, $propagation, $allow
))
$directory = [IO.Directory]::CreateDirectory($path, $security)
if ($directory.Attributes -band [IO.FileAttributes]::ReparsePoint) {
  throw 'The mailbox must not be a reparse point'
}
$actual = $directory.GetAccessControl()
$rules = @($actual.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
if (-not $actual.AreAccessRulesProtected -or $actual.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $user.Value -or
    $rules.Count -ne 1 -or $rules[0].IdentityReference.Value -ne $user.Value -or
    $rules[0].FileSystemRights -ne $rights -or $rules[0].InheritanceFlags -ne $inherit -or
    $rules[0].PropagationFlags -ne $propagation -or $rules[0].AccessControlType -ne $allow) {
  throw 'The mailbox ACL must grant access only to the current user'
}
`

/** Creates the mailbox if needed and checks that only its owner can access it. */
export async function preparePrivateMailbox(path: string): Promise<void> {
  if (process.platform === 'win32') {
    const powershell = join(
      process.env.SystemRoot ?? 'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe'
    )
    const script = Buffer.from(windowsMailboxScript, 'utf16le').toString('base64')
    try {
      await promisify(execFile)(
        powershell,
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', script],
        {
          env: { ...process.env, STARTER_MAILBOX_DIRECTORY: path },
          timeout: 10_000,
          windowsHide: true,
        }
      )
    } catch (error) {
      // Any PowerShell failure stops the write: the mailbox must never be readable by others.
      throw new RuntimeException('The development mailbox must have a private Windows ACL', {
        cause: error,
      })
    }
    return
  }

  await mkdir(path, { recursive: true, mode: 0o700 })
  const directory = await lstat(path)
  if (!directory.isDirectory() || (directory.mode & 0o777) !== 0o700) {
    throw new RuntimeException('The development mailbox must be a private directory (mode 0700)')
  }
}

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

    await preparePrivateMailbox(this.#directory)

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

/**
 * Creates Account Kit notifications that write each email to a private local folder.
 *
 * @throws `InvalidArgumentsException` in production, where a real email transport is required.
 */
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
