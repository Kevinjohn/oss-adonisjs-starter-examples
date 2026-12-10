import { execFile, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { test } from '@japa/runner'
import { readFixturePid, temporaryDirectory } from '../helpers/app_fixture.ts'

const runner = fileURLToPath(new URL('../../bin/pg.sh', import.meta.url))

function managedPostgresFixture(
  cleanup: (callback: () => void) => void,
  failure:
    | 'missing-id'
    | 'interrupted-child'
    | 'blocked-pull'
    | 'blocked-create'
    | 'blocked-start'
    | 'blocked-readiness'
    | 'blocked-query'
    | 'deferred-create-signal'
    | 'terminal'
) {
  const directory = temporaryDirectory()
  cleanup(() => rmSync(directory, { recursive: true, force: true }))
  const bin = join(directory, 'bin')
  const log = join(directory, 'docker.log')
  const terminated = join(directory, 'terminated')
  mkdirSync(bin)
  writeFileSync(
    join(bin, 'docker'),
    [
      '#!/usr/bin/env bash',
      'set -eu',
      'printf "%s\\n" "$*" >>"$FIXTURE_LOG"',
      'block() {',
      '  trap \'touch "$FIXTURE_DIR/terminated"; exit 0\' TERM',
      '  touch "$FIXTURE_DIR/blocked"',
      '  until [[ -f "$FIXTURE_DIR/release" ]]; do sleep 0.02; done',
      '  exit 23',
      '}',
      'case "$1" in',
      '  image)',
      '    if [[ "$2" == inspect && "$FIXTURE_FAILURE" == blocked-pull ]]; then exit 1; fi',
      '    if [[ "$2" == pull ]]; then block; fi',
      '    ;;',
      '  create)',
      '    if [[ "$FIXTURE_FAILURE" == blocked-pull && " $* " != *" --pull=never "* ]]; then block; fi',
      '    while (( $# > 0 )); do',
      '      if [[ "$1" == --label && "$2" == io.starter-examples.postgres.invocation=* ]]; then',
      '        printf "%s" "$2" >"$FIXTURE_DIR/invocation"',
      '        break',
      '      fi',
      '      shift',
      '    done',
      '    touch "$FIXTURE_DIR/container"',
      '    if [[ "$FIXTURE_FAILURE" == missing-id ]]; then exit 23; fi',
      '    if [[ "$FIXTURE_FAILURE" == blocked-create || "$FIXTURE_FAILURE" == deferred-create-signal ]]; then block; fi',
      '    echo owned-postgres',
      '    ;;',
      '  start)',
      '    if [[ "$FIXTURE_FAILURE" == blocked-start ]]; then block; fi',
      '    ;;',
      '  exec)',
      '    if [[ "$FIXTURE_FAILURE" == blocked-readiness && "$3" == pg_isready ]]; then block; fi',
      '    if [[ "$FIXTURE_FAILURE" == blocked-query && "$3" == psql ]]; then block; fi',
      '    ;;',
      '  container)',
      '    if [[ -f "$FIXTURE_DIR/container" && -f "$FIXTURE_DIR/invocation" &&',
      '          " $* " == *" label=$(cat "$FIXTURE_DIR/invocation") "* ]]; then echo owned-postgres; fi',
      '    ;;',
      '  rm)',
      '    [[ "$3" == owned-postgres ]] || exit 24',
      '    rm "$FIXTURE_DIR/container"',
      '    ;;',
      'esac',
    ].join('\n'),
    { mode: 0o755 }
  )
  writeFileSync(
    join(bin, 'pnpm'),
    [
      '#!/usr/bin/env bash',
      'trap \'touch "$FIXTURE_DIR/terminated"; exit 0\' TERM',
      'kill -TERM "$PPID"',
      'for ((attempt=0; attempt<150; attempt++)); do sleep 0.02; done',
      'exit 24',
    ].join('\n'),
    { mode: 0o755 }
  )
  let launcher = runner
  if (failure === 'deferred-create-signal') {
    launcher = join(directory, 'pg.sh')
    const registration = '  child=$!\n'
    const source = readFileSync(runner, 'utf8')
    if (!source.includes(registration))
      throw new Error('The launcher no longer registers a child here')
    writeFileSync(
      launcher,
      source.replace(registration, () =>
        [
          '  if [[ "$1" == docker && "$2" == create ]]; then',
          '    until [[ -f "$FIXTURE_DIR/blocked" ]]; do sleep 0.02; done',
          '    touch "$FIXTURE_DIR/deferred"',
          '    kill -TERM "$$"',
          '  fi',
          registration,
        ].join('\n')
      )
    )
  }
  const args = [launcher, 'test', '--kit', 'api']
  if (failure === 'terminal') {
    args.push('--install-browsers')
    writeFileSync(
      join(bin, 'node'),
      [
        '#!/bin/bash',
        `if [[ "$1" == -e ]]; then exec "${process.execPath}" "$@"; fi`,
        `exec "${process.execPath}" "$FIXTURE_DIR/terminal.cjs" "$@"`,
      ].join('\n'),
      { mode: 0o755 }
    )
    writeFileSync(
      join(directory, 'terminal.cjs'),
      [
        "const { openSync, readSync, writeFileSync } = require('node:fs')",
        "const { join } = require('node:path')",
        "if (!process.argv.includes('--install-browsers')) process.exit(1)",
        'const fixture = process.env.FIXTURE_DIR',
        "process.once('SIGTERM', () => { writeFileSync(join(fixture, 'terminated'), ''); process.exit(0) })",
        "const tty = openSync('/dev/tty', 'r+'); console.log('Fixture browser prompt: ')",
        'const input = Buffer.alloc(20); const count = readSync(tty, input)',
        "if (input.toString('utf8', 0, count).trim() !== 'continue') process.exit(2)",
        "writeFileSync(join(fixture, 'blocked'), '')",
        'setTimeout(() => process.exit(3), 6000)',
      ].join('\n')
    )
  }
  const terminalCommand =
    'exec bash -c \'printf "%s\\n" "$$" >"$FIXTURE_DIR/launcher.pid"; exec bash "$@"\' bash ' +
    args.map((arg) => JSON.stringify(arg)).join(' ')
  const result = Promise.withResolvers<number | string>()
  let timedOut = false
  const child = execFile(
    failure === 'terminal' ? 'script' : 'bash',
    failure === 'terminal' ? ['-qec', terminalCommand, '/dev/null'] : args,
    {
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        PG_CONTAINER_NAME: 'starter-examples-runner-fixture',
        DB_PORT: '55436',
        TMPDIR: directory,
        FIXTURE_DIR: directory,
        FIXTURE_FAILURE: failure,
        FIXTURE_LOG: log,
      },
    },
    (error) => {
      clearTimeout(watchdog)
      result.resolve(
        timedOut ? 'timeout' : error ? (error.signal ?? error.code ?? 'unknown failure') : 0
      )
    }
  )
  const watchdog = setTimeout(() => {
    timedOut = true
    writeFileSync(join(directory, 'release'), '')
    child.kill('SIGKILL')
  }, 8000)
  return {
    result: result.promise,
    interrupt: () => child.kill('SIGTERM'),
    directory,
    answer: () => child.stdin?.write('continue\n'),
    log,
    terminated,
  }
}

test('removes its Docker container when create fails before returning the id', async ({
  assert,
  cleanup,
}) => {
  const { result, log } = managedPostgresFixture(cleanup, 'missing-id')
  assert.equal(await result, 23)
  const commands = readFileSync(log, 'utf8')
  assert.match(commands, /container ls -aq .*io\.starter-examples\.postgres\.invocation=/)
  assert.include(commands, 'rm -fv owned-postgres')
})

for (const phase of [
  'blocked-pull',
  'blocked-create',
  'blocked-start',
  'blocked-readiness',
  'blocked-query',
] as const) {
  test(`cancels ${phase} without waiting for Docker to return`, async ({ assert, cleanup }) => {
    const { result, interrupt, directory, log, terminated } = managedPostgresFixture(cleanup, phase)
    const blocked = join(directory, 'blocked')
    try {
      for (let attempt = 0; attempt < 100 && !existsSync(blocked); attempt++) await delay(20)
      assert.isTrue(existsSync(blocked), 'Docker reached the interrupted operation')
      assert.isTrue(interrupt())
      assert.equal(await Promise.race([result, delay(2500, 'pending', { ref: false })]), 143)
      assert.isTrue(existsSync(terminated), 'Docker child received SIGTERM')
      assert.isFalse(existsSync(join(directory, 'container')))
      assert.isFalse(readdirSync(directory).some((name) => name.startsWith('starter-postgres.')))

      const commands = readFileSync(log, 'utf8')
      if (phase === 'blocked-pull') {
        assert.include(commands, 'image pull postgres:16')
        assert.notMatch(commands, /^create /m)
      } else {
        assert.match(commands, /^create --pull=never /m)
        if (phase === 'blocked-create') {
          assert.match(commands, /container ls -aq .*io\.starter-examples\.postgres\.invocation=/)
        }
        assert.include(commands, 'rm -fv owned-postgres')
      }
    } finally {
      writeFileSync(join(directory, 'release'), '')
      await result
    }
  }).timeout(10_000)
}

test('records the new app check before handling an immediate interruption', async ({
  assert,
  cleanup,
}) => {
  const { result, log, terminated } = managedPostgresFixture(cleanup, 'interrupted-child')
  assert.equal(await result, 143)
  assert.equal(readFileSync(terminated, 'utf8'), '')
  assert.include(readFileSync(log, 'utf8'), 'rm -fv owned-postgres')
})

test('cleans up after an interruption deferred until Docker child registration', async ({
  assert,
  cleanup,
}) => {
  const { result, directory, log } = managedPostgresFixture(cleanup, 'deferred-create-signal')
  assert.equal(await result, 143)
  assert.isTrue(existsSync(join(directory, 'deferred')))
  assert.isFalse(existsSync(join(directory, 'container')))
  assert.include(readFileSync(log, 'utf8'), 'rm -fv owned-postgres')
})

for (const [signal, status] of [
  ['SIGHUP', 129],
  ['SIGTERM', 143],
] as const) {
  test(`cancels the launcher from a controlling terminal after ${signal}`, async ({
    assert,
    cleanup,
  }) => {
    const { result, directory, answer, terminated } = managedPostgresFixture(cleanup, 'terminal')
    const blocked = join(directory, 'blocked')
    answer()
    for (let attempt = 0; attempt < 125 && !existsSync(blocked); attempt++) await delay(20)
    assert.isTrue(existsSync(blocked), 'The app installer read its controlling terminal')
    process.kill(readFixturePid(join(directory, 'launcher.pid')), signal)
    assert.equal(await Promise.race([result, delay(2500, 'pending', { ref: false })]), status)
    assert.isTrue(existsSync(terminated), 'The inherited foreground app was signalled')
    assert.isFalse(existsSync(join(directory, 'container')))
  }).skip(
    process.platform !== 'linux' || spawnSync('script', ['--version']).status !== 0,
    'Requires util-linux script'
  )
}
