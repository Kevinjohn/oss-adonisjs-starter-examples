import { execFile } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from '@japa/runner'
import { temporaryDirectory } from '../helpers/app_fixture.ts'

const runner = fileURLToPath(new URL('../../bin/pg.sh', import.meta.url))

function managedPostgresFixture(
  cleanup: (callback: () => void) => void,
  failure: 'missing-id' | 'interrupted-child'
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
      'case "$1" in',
      '  create)',
      '    while (( $# > 0 )); do',
      '      if [[ "$1" == --label && "$2" == io.starter-examples.postgres.invocation=* ]]; then',
      '        printf "%s" "$2" >"$FIXTURE_DIR/invocation"',
      '        break',
      '      fi',
      '      shift',
      '    done',
      '    touch "$FIXTURE_DIR/container"',
      '    if [[ "$FIXTURE_FAILURE" == missing-id ]]; then exit 23; fi',
      '    echo owned-postgres',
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
  return {
    result: new Promise<number | string | null>((resolve) => {
      execFile(
        'bash',
        [runner, 'test', '--kit', 'api'],
        {
          env: {
            ...process.env,
            PATH: `${bin}:${process.env.PATH}`,
            PG_CONTAINER_NAME: 'starter-examples-runner-fixture',
            DB_PORT: '55436',
            FIXTURE_DIR: directory,
            FIXTURE_FAILURE: failure,
            FIXTURE_LOG: log,
          },
          timeout: 8000,
        },
        (error) => resolve(error?.code ?? 0)
      )
    }),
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

test('records the new app check before handling an immediate interruption', async ({
  assert,
  cleanup,
}) => {
  const { result, log, terminated } = managedPostgresFixture(cleanup, 'interrupted-child')
  assert.equal(await result, 143)
  assert.equal(readFileSync(terminated, 'utf8'), '')
  assert.include(readFileSync(log, 'utf8'), 'rm -fv owned-postgres')
})
