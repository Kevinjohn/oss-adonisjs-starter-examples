import { test } from '@japa/runner'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { STARTER, testStarter } from '../../src/starter_test.ts'
import { exactly } from '../helpers/exact_message.ts'
import { fakeRunner } from '../helpers/fake_runner.ts'
import { temporaryDirectory, writeFiles } from '../helpers/app_fixture.ts'

const source = 'github:owner/repo/starters/inertia-react#v1.0.0'
const pillars = {
  authentication: 'session guard web',
  user: '#models/user / users / integer',
}
const knownUserDiagnostics = [
  {
    field: 'user.idType',
    message:
      'Model must expose one physical id primary column with the selected TypeScript id type',
    severity: 'error',
  },
  {
    field: 'user.model',
    message:
      'Resolve the imported Lucid BaseModel inheritance before using this model for generated migrations',
    severity: 'error',
  },
]

/** A fake runner whose setup preview prints `stdout`. */
function runnerWithPreview(stdout: string, status: number | null = 1) {
  const fake = fakeRunner()
  fake.runner.read = async (command, args, options) => {
    fake.calls.push({ command, args, cwd: options.cwd, env: options.env })
    return args[1] === 'account-kit:setup' ? { status, stdout } : { status: 0, stdout: '' }
  }
  return fake
}

const buildCommandLines = (calls: { command: string; args: string[] }[]) =>
  calls.map(({ command, args }) =>
    [command === process.execPath ? 'node' : command, ...args]
      .join(' ')
      .replace(/--input=\S+/, '--input=<choices>')
      .replace(/^node \S+ \S+my-app/, 'node <create-adonisjs> <app>')
  )

test.group('starter smoke test', () => {
  test('scaffolds with create-adonisjs, then checks and tests the new app', async ({ assert }) => {
    const { runner, calls } = runnerWithPreview(
      JSON.stringify({
        pillars,
        diagnostics: [
          ...knownUserDiagnostics,
          {
            field: 'config/account_kit.ts',
            message: 'Existing file differs. Resolve it manually; setup will not overwrite it',
            severity: 'error',
          },
        ],
      })
    )
    const log: string[] = []
    await testStarter({
      root: '/repo',
      source,
      runner,
      createAdonisjs: '/bin/create-adonisjs.js',
      log: (line) => log.push(line),
    })
    assert.deepEqual(buildCommandLines(calls), [
      `node <create-adonisjs> <app> --kit=${source} --pkg=pnpm --verbose`,
      'ls docs/getting-started.md',
      'node ace codegen',
      'node ace migration:run',
      'node ace account-kit:doctor',
      'node ace access-control:doctor',
      'pnpm verify:routes',
      'node ace account-kit:setup --input=<choices>',
      'pnpm typecheck',
      'pnpm lint',
      'pnpm build',
      'pnpm test',
    ])
    const app = calls[1].cwd
    assert.isTrue(calls.slice(1).every((call) => call.cwd === app))
    assert.isFalse(existsSync(app), 'the scaffolded app is removed')
    assert.lengthOf(
      log.filter((line) => line.startsWith('$ node ace account-kit:setup ')),
      1
    )
    assert.include(
      log,
      'account-kit:setup checked session guard web for #models/user / users / integer'
    )
  })

  for (const [label, output] of [
    ['skipped cases', 'Tests  77 passed, 1 skipped (78)\n'],
    ['pending cases', 'Tests  1 passed, 1 todo (2)\n'],
    ['an empty suite', 'Tests  0 passed (0)\n'],
    ['a missing summary', 'Suite finished\n'],
    ['inconsistent totals', 'Tests  1 passed (2)\n'],
  ]) {
    test(`standalone starter rejects ${label} after a successful command`, async ({ assert }) => {
      const { runner } = runnerWithPreview(JSON.stringify({ pillars, diagnostics: [] }))
      const run = runner.run
      let app = ''
      runner.run = async (command, args, settings) => {
        if (command !== 'pnpm' || args[0] !== 'test') return run(command, args, settings)
        app = settings.cwd
        assert.isTrue(existsSync(app))
        settings.onOutput?.(output)
      }
      await assert.rejects(
        () => testStarter({ root: '/repo', source, runner, createAdonisjs: 'x', log: () => {} }),
        exactly('Incomplete test results for pnpm test')
      )
      assert.isNotEmpty(app)
      assert.isFalse(existsSync(app), 'the scaffolded app is removed after rejection')
    })
  }

  test('accepts a split summary and forwards each chunk to the matrix', async ({ assert }) => {
    const { runner } = runnerWithPreview(JSON.stringify({ pillars, diagnostics: [] }))
    const run = runner.run
    const chunks = ['Tests  78 pass', 'ed (78)\n']
    runner.run = async (command, args, settings) => {
      if (command !== 'pnpm' || args[0] !== 'test') return run(command, args, settings)
      for (const chunk of chunks) settings.onOutput?.(chunk)
    }
    const received: string[] = []
    await testStarter({
      root: '/repo',
      source,
      runner,
      createAdonisjs: 'x',
      log: () => {},
      onTestOutput: (chunk) => received.push(chunk),
    })
    assert.deepEqual(received, chunks)
  })

  test('fails when guided setup cannot read the guard or the user model', async ({ assert }) => {
    for (const stdout of [
      JSON.stringify({
        pillars: { ...pillars, authentication: 'no session guard' },
        diagnostics: [],
      }),
      JSON.stringify({ pillars: { ...pillars, user: 'unknown' }, diagnostics: [] }),
      JSON.stringify({ pillars }),
      JSON.stringify({
        pillars,
        diagnostics: [
          {
            field: 'authentication.guard',
            message:
              'Selected guard must load the selected user model through its conventional user provider',
            severity: 'error',
          },
        ],
      }),
      JSON.stringify({
        pillars,
        diagnostics: [
          ...knownUserDiagnostics,
          { field: 'user.model', message: 'Could not load user model', severity: 'error' },
        ],
      }),
      JSON.stringify({
        pillars,
        diagnostics: [{ field: 'user.idType', message: 'Expected a UUID', severity: 'error' }],
      }),
      JSON.stringify({
        pillars,
        diagnostics: [{ ...knownUserDiagnostics[0], field: 'user.table' }],
      }),
      'not json',
    ]) {
      const { runner, calls } = runnerWithPreview(stdout)
      await assert.rejects(
        () => testStarter({ root: '/repo', source, runner, createAdonisjs: 'x', log: () => {} }),
        exactly(
          `account-kit:setup did not read the starter's session guard and user model:\n${stdout}`
        )
      )
      assert.notInclude(buildCommandLines(calls), 'pnpm test')
    }
  })

  test('rejects buffered setup output when the setup process was terminated', async ({
    assert,
  }) => {
    const stdout = JSON.stringify({ pillars, diagnostics: [] })
    const { runner, calls } = runnerWithPreview(stdout, null)
    await assert.rejects(
      () => testStarter({ root: '/repo', source, runner, createAdonisjs: 'x', log: () => {} }),
      exactly(
        `account-kit:setup did not read the starter's session guard and user model:\n${stdout}`
      )
    )
    assert.notInclude(buildCommandLines(calls), 'pnpm typecheck')
  })

  test('fails when the committed generated files are out of date', async ({ assert }) => {
    const { runner, calls } = runnerWithPreview(JSON.stringify({ pillars, diagnostics: [] }))
    const run = runner.run
    runner.run = async (command, args, options) => {
      await run(command, args, options)
      if (args[0] === 'ace' && args[1] === 'codegen') {
        writeFiles(options.cwd, { '.adonisjs/server/controllers.ts': 'export {}\n' })
      }
    }
    await assert.rejects(
      () => testStarter({ root: '/repo', source, runner, createAdonisjs: 'x', log: () => {} }),
      exactly(
        `${STARTER}/.adonisjs is out of date (server/controllers.ts). Run node ace codegen in ${STARTER} and commit the result.`
      )
    )
    assert.notInclude(buildCommandLines(calls), 'node ace migration:run')
  })

  test('checks an external source against the committed checkout schema', async ({
    assert,
    cleanup,
  }) => {
    const root = temporaryDirectory()
    cleanup(() => rmSync(root, { recursive: true, force: true }))
    writeFiles(root, { [join(STARTER, 'database/schema.ts')]: 'export class CommittedSchema {}\n' })
    const { runner, calls } = runnerWithPreview(JSON.stringify({ pillars, diagnostics: [] }))
    await assert.rejects(
      () => testStarter({ root, source, runner, createAdonisjs: 'x', log: () => {} }),
      exactly(
        `${STARTER}/database/schema.ts is out of date. Run node ace migration:run in ${STARTER} and commit database/schema.ts.`
      )
    )
    assert.notInclude(buildCommandLines(calls), 'node ace account-kit:doctor')
  })

  test('refuses an uncommitted starter when no source is given', async ({ assert }) => {
    const { runner, calls } = fakeRunner({
      [`git status --porcelain --untracked-files=all -- ${STARTER}`]: {
        status: 0,
        stdout: ` M ${STARTER}/config/auth.ts\n`,
      },
    })
    await assert.rejects(
      () => testStarter({ root: '/repo', runner, createAdonisjs: 'x', log: () => {} }),
      exactly(
        `${STARTER} has uncommitted changes. The smoke test scaffolds the committed starter, so commit them first.`
      )
    )
    assert.lengthOf(calls, 1)
    assert.equal(calls[0].cwd, '/repo')
  })

  test('runs every command with the new app .env host and limiter store', async ({ assert }) => {
    const { runner, calls } = runnerWithPreview(JSON.stringify({ pillars, diagnostics: [] }))
    await testStarter({ root: '/repo', source, runner, createAdonisjs: 'x', log: () => {} })
    for (const call of calls) {
      assert.notProperty(call.env, 'HOST')
      assert.notProperty(call.env, 'LIMITER_STORE')
    }
  })

  test('uses the committed local archive by default and closes its loopback server', async ({
    assert,
  }) => {
    const root = fileURLToPath(new URL('../../', import.meta.url))
    const { runner, calls } = runnerWithPreview(JSON.stringify({ pillars, diagnostics: [] }))
    const run = runner.run
    let servedUrl = ''
    let served = false
    runner.run = async (command, args, options) => {
      if (args.includes('--pkg=pnpm')) {
        servedUrl = args.find((arg) => arg.startsWith('--kit='))!.slice('--kit='.length)
        const response = await fetch(servedUrl, { method: 'HEAD' })
        served = response.status === 200
      }
      await run(command, args, options)
      if (args[1] === 'migration:run') {
        writeFiles(options.cwd, {
          'database/schema.ts': readFileSync(join(root, STARTER, 'database/schema.ts'), 'utf8'),
        })
      }
    }

    await testStarter({ root, runner, createAdonisjs: 'x', log: () => {} })
    assert.equal(calls[0].command, 'git')
    assert.deepEqual(calls[0].args, [
      'status',
      '--porcelain',
      '--untracked-files=all',
      '--',
      STARTER,
    ])
    assert.equal(calls[0].cwd, root)
    assert.equal(calls[1].command, 'git')
    assert.deepEqual(calls[1].args.slice(0, 4), [
      'archive',
      '--format=tar.gz',
      '--prefix=inertia-react/',
      '-o',
    ])
    assert.match(servedUrl, /^http:\/\/127\.0\.0\.1:\d+\/inertia-react\.tar\.gz$/)
    assert.isTrue(served, 'create-adonisjs can reach the archive while scaffolding')
    assert.include(calls[2].args, `--kit=${servedUrl}`)
    const failure = await fetch(servedUrl, { method: 'HEAD' }).then(
      () => undefined,
      (error: unknown) => error
    )
    assert.instanceOf(failure, TypeError)
    assert.equal((failure as TypeError & { cause?: { code?: string } }).cause?.code, 'ECONNREFUSED')
  })

  test('passes the download token to create-adonisjs only', async ({ assert, cleanup }) => {
    const previous = process.env.GIGET_AUTH
    process.env.GIGET_AUTH = 'download-token'
    cleanup(() => {
      if (previous === undefined) delete process.env.GIGET_AUTH
      else process.env.GIGET_AUTH = previous
    })
    const { runner, calls } = runnerWithPreview(JSON.stringify({ pillars, diagnostics: [] }))
    await testStarter({ root: '/repo', source, runner, createAdonisjs: 'x', log: () => {} })
    assert.equal(calls[0].env.GIGET_AUTH, 'download-token')
    assert.isTrue(calls.slice(1).every((call) => call.env.GIGET_AUTH === undefined))
  })

  test('removes the scaffolded app when the run is interrupted', async ({ assert, cleanup }) => {
    const exit = process.exit
    cleanup(() => {
      process.exit = exit
    })
    const before = new Set(process.listeners('SIGTERM'))
    const { runner, stopped } = runnerWithPreview(JSON.stringify({ pillars, diagnostics: [] }))
    const run = runner.run
    let app = ''
    let appWhenStopped = false
    runner.stopRunning = async () => {
      appWhenStopped = existsSync(app)
      stopped.push('running commands')
    }
    let exitCode: number | undefined
    runner.run = async (command, args, options) => {
      await run(command, args, options)
      if (args[1] !== 'migration:run') return
      app = options.cwd
      const onSignal = process.listeners('SIGTERM').find((listener) => !before.has(listener))
      // Replace the non-returning production exit so this test can inspect cleanup and the code.
      process.exit = ((code: number) => {
        exitCode = code
        throw new Error('exited')
      }) as typeof process.exit
      await onSignal?.('SIGTERM')
    }
    await assert.rejects(
      () => testStarter({ root: '/repo', source, runner, createAdonisjs: 'x', log: () => {} }),
      'exited'
    )
    assert.equal(exitCode, 143)
    assert.deepEqual(stopped, ['running commands'])
    assert.isTrue(appWhenStopped, 'the command in progress stops before its folder is removed')
    assert.isFalse(existsSync(app))
    assert.deepEqual(new Set(process.listeners('SIGTERM')), before)
  })

  test('does not dispatch after a pending read completes during interruption', async ({
    assert,
    cleanup,
  }) => {
    const exit = process.exit
    cleanup(() => {
      process.exit = exit
    })
    const before = new Set(process.listeners('SIGTERM'))
    const { runner, calls } = runnerWithPreview(JSON.stringify({ pillars, diagnostics: [] }))
    const readStarted: { resolve?: (value: { status: number; stdout: string }) => void } = {}
    let pendingRead = false
    const originalRead = runner.read
    runner.read = async (command, args, options) => {
      if (args[1] !== 'account-kit:setup') return originalRead(command, args, options)
      pendingRead = true
      const signalListener = process.listeners('SIGTERM').find((listener) => !before.has(listener))
      assert.isFunction(signalListener)
      signalTask = Promise.resolve(signalListener!('SIGTERM')).then(() => undefined)
      return new Promise((resolve) => {
        readStarted.resolve = resolve
      })
    }

    let releaseStop: (() => void) | undefined
    let stopStarted = false
    runner.stopRunning = async () => {
      stopStarted = true
      await new Promise<void>((resolve) => {
        releaseStop = resolve
      })
    }
    let app = ''
    let exitCode: number | undefined
    let signalTask: Promise<void> | undefined
    const run = runner.run
    runner.run = async (command, args, options) => {
      await run(command, args, options)
      if (args[1] === 'migration:run') {
        app = options.cwd
        // Replace process termination so the test can assert cleanup after interruption.
        process.exit = ((code: number) => {
          exitCode = code
          throw new Error('exited')
        }) as typeof process.exit
      }
    }

    const task = testStarter({ root: '/repo', source, runner, createAdonisjs: 'x', log: () => {} })
    while (!pendingRead || !stopStarted) await new Promise((resolve) => setImmediate(resolve))
    assert.isTrue(existsSync(app), 'cleanup waits while stopping is pending')
    readStarted.resolve!({
      status: 0,
      stdout: JSON.stringify({ pillars, diagnostics: [] }),
    })
    releaseStop!()
    await assert.rejects(() => task, 'exited')
    assert.notInclude(buildCommandLines(calls), 'pnpm typecheck')
    assert.isFalse(existsSync(app), 'the app is removed after interruption cleanup settles')
    await signalTask
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(exitCode, 143)
  })

  test('ships tmp/.gitkeep so a fresh clone can open its SQLite database', async ({ assert }) => {
    const root = fileURLToPath(new URL('../../', import.meta.url))
    assert.isTrue(existsSync(`${root}${STARTER}/tmp/.gitkeep`))
  })

  test('documents a pnpm create command that reaches create-adonisjs flags', async ({ assert }) => {
    // pnpm passes a `--` separator through, so create-adonisjs would ignore the kit flag after it.
    const root = fileURLToPath(new URL('../../', import.meta.url))
    const documents = [
      'README.md',
      'CHANGELOG.md',
      `${STARTER}/README.md`,
      'docs/cookbook/adopt-in-existing-app.md',
    ]
    for (const document of documents) {
      const commands = readFileSync(`${root}${document}`, 'utf8')
        .split('\n')
        .filter((line) => line.includes('pnpm create adonisjs'))
      assert.isNotEmpty(commands, document)
      for (const command of commands) assert.notMatch(command, / -- /, document)
    }
  })

  test('the starter builds better-sqlite3 under old and new pnpm build settings', ({ assert }) => {
    const root = fileURLToPath(new URL('../../', import.meta.url))
    const workspace = readFileSync(`${root}${STARTER}/pnpm-workspace.yaml`, 'utf8')
    assert.match(workspace, /^allowBuilds:\n(?: {2}.*\n)* {2}better-sqlite3: true$/m)
    assert.match(workspace, /^onlyBuiltDependencies:\n(?: {2}.*\n)* {2}- better-sqlite3$/m)
  })
})
