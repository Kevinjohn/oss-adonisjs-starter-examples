import { execFile, execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from '@japa/runner'
import { setTimeout as delay } from 'node:timers/promises'
import { temporaryDirectory } from '../helpers/app_fixture.ts'

function fixture(cleanup: (fn: () => void) => void, blocked: boolean) {
  const cwd = temporaryDirectory()
  cleanup(() => rmSync(cwd, { force: true, recursive: true }))
  for (const directory of ['bin', 'src']) {
    cpSync(new URL(`../../${directory}/`, import.meta.url), join(cwd, directory), {
      recursive: true,
    })
  }
  mkdirSync(join(cwd, 'node_modules'))
  mkdirSync(join(cwd, 'commands'))
  writeFileSync(join(cwd, 'package.json'), '{"type":"module"}')
  writeFileSync(
    join(cwd, 'tsconfig.json'),
    '{"compilerOptions":{"rewriteRelativeImportExtensions":true}}'
  )
  writeFileSync(join(cwd, 'example.md'), 'before')
  const git = (...args: string[]) => execFileSync('git', args, { cwd, stdio: 'ignore' })
  git('init')
  git('-c', 'user.name=Check Fixture', '-c', 'user.email=check@example.test', 'add', 'example.md')
  git(
    '-c',
    'user.name=Check Fixture',
    '-c',
    'user.email=check@example.test',
    'commit',
    '-m',
    'Initial fixture'
  )
  writeFileSync(join(cwd, 'example.md'), 'after')
  const gitExecutable = execFileSync('which', ['git'], { encoding: 'utf8' }).trim()
  writeFileSync(join(cwd, 'commands/git'), `#!/bin/bash\nexec "${gitExecutable}" "$@"\n`, {
    mode: 0o755,
  })

  const ready = join(cwd, 'ready')
  const stopped = join(cwd, 'stopped')
  if (blocked) {
    writeFileSync(
      join(cwd, 'commands/pnpm'),
      [
        `#!${process.execPath}`,
        "import { writeFileSync } from 'node:fs'",
        `process.once('SIGHUP', () => { writeFileSync(${JSON.stringify(stopped)}, ''); process.exit(0) })`,
        `writeFileSync(${JSON.stringify(ready)}, '')`,
        'setTimeout(() => process.exit(2), 5000)',
      ].join('\n'),
      { mode: 0o755 }
    )
  }
  return {
    ready,
    stopped,
    args: [
      '--import',
      import.meta.resolve('@poppinss/ts-exec'),
      'bin/check_changed.ts',
      '--static',
      'HEAD',
    ],
    options: { cwd, env: { ...process.env, PATH: join(cwd, 'commands') } },
  }
}

test('the changed-check CLI forwards terminal hangup to its owned command', async ({
  assert,
  cleanup,
}) => {
  const { args, options, ready, stopped } = fixture(cleanup, true)
  const child = spawn(process.execPath, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] })
  const closed = once(child, 'close')
  let stderr = ''
  child.stderr.on('data', (chunk: Buffer) => {
    stderr += chunk.toString()
  })
  try {
    await Promise.race([
      (async () => {
        while (!existsSync(ready) && child.exitCode === null && child.signalCode === null) {
          await delay(20)
        }
      })(),
      closed,
    ])
    assert.isTrue(existsSync(ready), `The step did not become ready: ${stderr}`)
    assert.isTrue(child.kill('SIGHUP'))
    assert.deepEqual(await closed, [129, null])
    assert.isTrue(existsSync(stopped))
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM')
    await closed
  }
}).skip(process.platform === 'win32', 'SIGHUP requires a POSIX host')

test('the changed-check CLI reports a missing command as a failed step', async ({
  assert,
  cleanup,
}) => {
  const { args, options } = fixture(cleanup, false)
  const result = await new Promise<{ code: string | number | null | undefined; output: string }>(
    (done) => {
      execFile(process.execPath, args, options, (error, stdout, stderr) => {
        done({ code: error?.code, output: `${stdout}${stderr}` })
      })
    }
  )
  assert.equal(result.code, 1)
  assert.include(result.output, 'format: fail')
  assert.include(result.output, 'Could not launch pnpm')
  assert.notInclude(result.output, 'Unhandled')
}).skip(process.platform === 'win32', 'The fixture uses POSIX executables')
