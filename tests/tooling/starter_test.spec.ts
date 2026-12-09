import { test } from '@japa/runner'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { STARTER, testStarter } from '../../src/starter_test.ts'
import { exactly } from '../helpers/exact_message.ts'
import { fakeRunner } from '../helpers/fake_runner.ts'
import { writeFiles } from '../helpers/app_fixture.ts'

const source = 'github:owner/repo/starters/inertia-react#v1.0.0'
const pillars = {
  authentication: 'session guard web',
  user: '#models/user / users / integer',
}
/** A fake runner whose setup preview prints `stdout`. */
function runnerWithPreview(stdout: string) {
  const fake = fakeRunner()
  fake.runner.read = async (command, args, options) => {
    fake.calls.push({ command, args, cwd: options.cwd, env: options.env })
    return args[1] === 'account-kit:setup' ? { status: 1, stdout } : { status: 0, stdout: '' }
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
    const { runner, calls } = runnerWithPreview(JSON.stringify({ pillars, diagnostics: [] }))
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
    assert.include(
      log,
      'account-kit:setup reads session guard web and #models/user / users / integer'
    )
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

  test('runs the new app on its own .env host and limiter store', async ({ assert }) => {
    const { runner, calls } = runnerWithPreview(JSON.stringify({ pillars, diagnostics: [] }))
    await testStarter({ root: '/repo', source, runner, createAdonisjs: 'x', log: () => {} })
    for (const call of calls.slice(1)) {
      assert.notProperty(call.env, 'HOST')
      assert.notProperty(call.env, 'LIMITER_STORE')
    }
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
