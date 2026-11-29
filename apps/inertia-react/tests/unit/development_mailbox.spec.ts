import { execFile } from 'node:child_process'
import { chmod, lstat, mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { test } from '@japa/runner'
import { createDevelopmentNotifications } from '#config/development_mailbox'

test.group('development mailbox', () => {
  const windows = process.platform === 'win32'

  async function runWindowsAclScript(path: string, command: string) {
    const powershell = join(
      process.env.SystemRoot ?? 'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe'
    )
    await promisify(execFile)(
      powershell,
      [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-EncodedCommand',
        Buffer.from(`$ErrorActionPreference = 'Stop'\n${command}`, 'utf16le').toString('base64'),
      ],
      {
        env: { ...process.env, STARTER_MAILBOX_TEST_PATH: path },
        timeout: 10_000,
        windowsHide: true,
      }
    )
  }

  async function assertWindowsPrivateAcl(path: string) {
    await runWindowsAclScript(
      path,
      `
$security = Get-Acl -LiteralPath $env:STARTER_MAILBOX_TEST_PATH
$user = [Security.Principal.WindowsIdentity]::GetCurrent().User
$rules = @($security.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
if ($rules.Count -ne 1 -or $rules[0].IdentityReference.Value -ne $user.Value -or
    $rules[0].AccessControlType -ne [Security.AccessControl.AccessControlType]::Allow) {
  throw 'Expected an owner-only ACL'
}
`
    )
  }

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
    const directory = join(root, 'mailbox [test] $literal')
    const notifications = createDevelopmentNotifications({
      directory,
      brandName: 'Starter',
      environment: 'development',
    })

    await notifications.passwordResetProvision(account, actionUrl)
    await notifications.passwordResetProvision(account, `${actionUrl}-next`)

    if (windows) {
      await assertWindowsPrivateAcl(directory)
    } else {
      const directoryStats = await lstat(directory)
      assert.equal(directoryStats.mode & 0o777, 0o700)
    }
    const previews = await readdir(directory)
    assert.lengthOf(previews, 2)
    const contents = await Promise.all(
      previews.map(async (filename) => {
        const path = join(directory, filename)
        assert.match(filename, /^[a-f0-9-]+\.txt$/)
        if (windows) {
          await assertWindowsPrivateAcl(path)
        } else {
          const fileStats = await lstat(path)
          assert.equal(fileStats.mode & 0o777, 0o600)
        }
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
  }).timeout(windows ? 30_000 : 2000)

  test('refuses to write into a mailbox directory with broad permissions', async ({
    assert,
    cleanup,
  }) => {
    const root = await mkdtemp(join(tmpdir(), 'starter-mailbox-'))
    cleanup(() => rm(root, { recursive: true, force: true }))
    const directory = join(root, 'mailbox [test] $literal')
    await mkdir(directory)
    if (windows) {
      await runWindowsAclScript(
        directory,
        `
$path = $env:STARTER_MAILBOX_TEST_PATH
$security = Get-Acl -LiteralPath $path
$everyone = [Security.Principal.SecurityIdentifier]::new('S-1-1-0')
$security.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
  $everyone, [Security.AccessControl.FileSystemRights]::Read,
  [Security.AccessControl.AccessControlType]::Allow
))
Set-Acl -LiteralPath $path -AclObject $security
`
      )
    } else {
      await chmod(directory, 0o755)
    }
    const notifications = createDevelopmentNotifications({
      directory,
      brandName: 'Starter',
      environment: 'development',
    })

    await assert.rejects(
      () => notifications.passwordResetProvision(account, actionUrl),
      windows
        ? 'The development mailbox must have a private Windows ACL'
        : 'The development mailbox must be a private directory (mode 0700)'
    )
    assert.isEmpty(await readdir(directory))
  }).timeout(windows ? 30_000 : 2000)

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
