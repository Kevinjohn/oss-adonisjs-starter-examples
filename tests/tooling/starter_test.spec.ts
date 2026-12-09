import { test } from '@japa/runner'
import { existsSync } from 'node:fs'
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

const lines = (calls: { command: string; args: string[] }[]) =>
  calls.map(({ command, args }) =>
    [command === process.execPath ? 'node' : command, ...args]
      .join(' ')
      .replace(/--input=\S+/, '--input=<choices>')
      .replace(/^node \S+ \S+my-app/, 'node <create-adonisjs> <app>')
  )

test.group('starter smoke test', () => {
  test('scaffolds with create-adonisjs, then checks and tests the new app', async ({ assert }) => {
    const { runner, calls } = runnerWithPreview(JSON.stringify({ pillars }))
    const log: string[] = []
    await testStarter({
      root: '/repo',
      source,
      runner,
      createAdonisjs: '/bin/create-adonisjs.js',
      log: (line) => log.push(line),
    })
    assert.deepEqual(lines(calls), [
      `node <create-adonisjs> <app> --kit=${source} --pkg=pnpm --verbose`,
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
      JSON.stringify({ pillars: { ...pillars, authentication: 'no session guard' } }),
      JSON.stringify({ pillars: { ...pillars, user: 'unknown' } }),
      'not json',
    ]) {
      const { runner, calls } = runnerWithPreview(stdout)
      await assert.rejects(
        () => testStarter({ root: '/repo', source, runner, createAdonisjs: 'x', log: () => {} }),
        exactly(
          `account-kit:setup did not read the starter's session guard and user model:\n${stdout}`
        )
      )
      assert.notInclude(lines(calls), 'pnpm test')
    }
  })

  test('fails when the committed generated files are out of date', async ({ assert }) => {
    const { runner, calls } = runnerWithPreview(JSON.stringify({ pillars }))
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
    assert.notInclude(lines(calls), 'node ace migration:run')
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
})
