import { test } from '@japa/runner'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { processRunner } from '../../src/command_runner.ts'
import { readFixturePid, temporaryDirectory } from '../helpers/app_fixture.ts'

async function waitFor(predicate: () => boolean, message: string): Promise<void> {
  const deadline = Date.now() + 5000
  while (!predicate() && Date.now() < deadline) await delay(10, undefined, { ref: false })
  if (!predicate()) throw new Error(message)
}

test.group('process runner', () => {
  test('requires a complete positive fixture PID before signaling', ({ assert, cleanup }) => {
    const cwd = temporaryDirectory()
    cleanup(() => rmSync(cwd, { force: true, recursive: true }))
    const record = join(cwd, 'pid')
    for (const invalid of ['', '0\n', '-2\n', '123', '9007199254740992\n']) {
      writeFileSync(record, invalid)
      assert.throws(() => readFixturePid(record), /Invalid fixture PID record/)
    }
    writeFileSync(record, '123\n')
    assert.equal(readFixturePid(record), 123)
  })

  test('reports exit without waiting for a worker that inherited the output pipes', async ({
    assert,
  }) => {
    const cwd = temporaryDirectory()
    const background = processRunner({ stream: false }).start(
      process.execPath,
      [
        '-e',
        [
          "const { spawn } = require('node:child_process')",
          "const worker = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 2000)'], { stdio: 'inherit' })",
          "worker.once('spawn', () => process.exit(7))",
        ].join('\n'),
      ],
      { cwd, env: process.env }
    )
    try {
      const outcome = await Promise.race([
        background.exited,
        delay(1000, new Error('Worker still holds output pipes')),
      ])
      assert.include(outcome.message, 'Background command exited (7)')
    } finally {
      try {
        await background.stop()
      } finally {
        rmSync(cwd, { recursive: true, force: true })
      }
    }
  })

  test('reports a failed child command and its captured output', async ({ assert }) => {
    const cwd = temporaryDirectory()
    try {
      const result = await processRunner({ stream: false })
        .run(
          process.execPath,
          [
            '-e',
            "process.stdout.write('started\\n'); process.stderr.write('failed\\n'); process.exitCode = 7",
          ],
          { cwd, env: process.env }
        )
        .then(
          () => ({ error: undefined }),
          (error: unknown) => ({ error })
        )
      assert.isDefined(result.error)
      if (!(result.error instanceof Error)) throw result.error
      assert.include(result.error.message, `Command failed with exit 7: ${process.execPath}`)
      assert.include(result.error.message, `in ${cwd}`)
      assert.include(result.error.message, 'started\n')
      assert.include(result.error.message, 'failed\n')
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  })

  test('delivers stdout and stderr to a check that collects its summary', async ({ assert }) => {
    const cwd = temporaryDirectory()
    const chunks: string[] = []
    try {
      await processRunner({ stream: false }).run(
        process.execPath,
        ['-e', "console.log('Tests  1 passed (1)'); console.error('diagnostic')"],
        { cwd, env: process.env, onOutput: (chunk) => chunks.push(chunk) }
      )
      assert.include(chunks.join(''), 'Tests  1 passed (1)')
      assert.include(chunks.join(''), 'diagnostic')
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  })

  test('stops a command still running for an interrupted caller', async ({ assert }) => {
    const cwd = temporaryDirectory()
    try {
      const runner = processRunner({ stream: false })
      const result = runner
        .run(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], { cwd, env: process.env })
        .then(
          () => 'finished',
          (error: Error) => error.message
        )
      await delay(200)
      const started = Date.now()
      await runner.stopRunning()
      assert.include(await result, 'Command failed with exit null')
      assert.isBelow(Date.now() - started, 5000)
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  })

  for (const [label, interactive] of [
    ['app check', false],
    ['non-TTY installer', true],
  ] as const) {
    test(`stops the subprocess group of an interrupted ${label}`, async ({ assert, cleanup }) => {
      const cwd = temporaryDirectory()
      const ready = join(cwd, 'ready')
      const terminated = join(cwd, 'terminated')
      const release = join(cwd, 'release')
      const worker = [
        "const fs = require('node:fs')",
        `process.once('SIGTERM', () => { fs.writeFileSync(${JSON.stringify(terminated)}, ''); process.exit(0) })`,
        `const timer = setInterval(() => { if (fs.existsSync(${JSON.stringify(release)})) process.exit(0) }, 20)`,
        'setTimeout(() => { clearInterval(timer); process.exit(0) }, 5000)',
        `fs.writeFileSync(${JSON.stringify(ready)}, '')`,
      ].join('\n')
      const parent = [
        "const { spawn } = require('node:child_process')",
        `spawn(process.execPath, ['-e', ${JSON.stringify(worker)}], { stdio: 'inherit' })`,
      ].join('\n')
      const runner = processRunner({ stream: false, commandGroups: true })
      const command = runner
        .run(process.execPath, ['-e', parent], { cwd, env: process.env, interactive })
        .then(
          () => undefined,
          (error: unknown) => error
        )
      cleanup(async () => {
        writeFileSync(release, '')
        try {
          await command
        } finally {
          rmSync(cwd, { recursive: true, force: true })
        }
      })
      await waitFor(() => existsSync(ready), 'Worker did not register signal handling')
      await runner.stopRunning()
      assert.instanceOf(await command, Error)
      assert.isTrue(existsSync(terminated), 'Worker did not receive SIGTERM')
    })
  }

  test('settles cleanup when a descendant keeps captured output pipes open', async ({
    assert,
    cleanup,
  }) => {
    const cwd = temporaryDirectory()
    const readyFile = join(cwd, 'worker.ready')
    const releaseFile = join(cwd, 'release')
    const finishedFile = join(cwd, 'worker.finished')
    const awaitRelease = `
      const fs = require('node:fs')
      const check = setInterval(() => {
        if (fs.existsSync(${JSON.stringify(releaseFile)})) finish()
      }, 10)
      const timeout = setTimeout(finish, 8000)
      function finish() {
        clearInterval(check)
        clearTimeout(timeout)
        onRelease()
      }
    `
    const workerScript = [
      awaitRelease,
      `function onRelease() { fs.writeFileSync(${JSON.stringify(finishedFile)}, '') }`,
      `fs.writeFileSync(${JSON.stringify(readyFile)}, '')`,
    ].join('\n')
    const parentScript = [
      awaitRelease,
      'function onRelease() { process.exit(0) }',
      "const { spawn } = require('node:child_process')",
      `spawn(process.execPath, ['-e', ${JSON.stringify(workerScript)}], { stdio: 'inherit' })`,
    ].join('\n')
    const runner = processRunner({ stream: false })
    const command = runner
      .run(process.execPath, ['-e', parentScript], { cwd, env: process.env })
      .then(
        () => undefined,
        (error: unknown) => error
      )
    cleanup(async () => {
      writeFileSync(releaseFile, '')
      await command
      try {
        if (existsSync(readyFile)) {
          await waitFor(() => existsSync(finishedFile), 'Worker did not release its pipes')
        }
      } finally {
        rmSync(cwd, { recursive: true, force: true })
      }
    })
    await waitFor(() => existsSync(readyFile), 'Worker did not acquire the pipes')
    const stopped = await Promise.race([
      runner.stopRunning().then(() => true),
      delay(1500, false, { ref: false }),
    ])
    assert.isTrue(stopped, 'the direct child should close while the worker is still running')
    assert.instanceOf(await command, Error)
    assert.isFalse(existsSync(finishedFile))
  })
})

for (const cancel of [false, true]) {
  test(
    cancel
      ? 'cancels a prompted terminal installer and its descendants'
      : 'completes a prompted terminal installer',
    async ({ assert, cleanup }) => {
      const cwd = temporaryDirectory()
      cleanup(() => rmSync(cwd, { force: true, recursive: true }))
      const fixture = join(cwd, 'prompt.mts')
      const worker = [
        "const { writeFileSync } = require('node:fs')",
        "process.once('SIGTERM', () => { writeFileSync('worker-terminated', ''); process.exit(0) })",
        "writeFileSync('worker-ready', '')",
        'setTimeout(() => process.exit(2), 5000)',
      ].join('\n')
      const installer = [
        "const { openSync, readSync, writeSync } = require('node:fs')",
        "const { spawn } = require('node:child_process')",
        "const tty = openSync('/dev/tty', 'r+'); writeSync(tty, 'Fixture prompt: ')",
        'const input = Buffer.alloc(20); const length = readSync(tty, input)',
        "if (input.toString('utf8', 0, length).trim() !== 'continue') process.exit(3)",
        "console.log('Fixture prompt received the answer')",
        `if (${cancel}) spawn(process.execPath, ['-e', ${JSON.stringify(worker)}], { stdio: 'inherit' })`,
      ].join('\n')
      writeFileSync(
        fixture,
        `
      import { writeFileSync } from 'node:fs'
      import { processRunner } from ${JSON.stringify(new URL('../../src/command_runner.ts', import.meta.url).href)}
      const runner = processRunner({ stream: true, commandGroups: true })
      process.once('SIGTERM', () => { void runner.stopRunning() })
      writeFileSync('supervisor', String(process.pid) + '\\n')
      const command = runner.run(process.execPath, ['-e', ${JSON.stringify(installer)}], {
        cwd: process.cwd(), env: process.env, interactive: true
      }).catch((error) => { if (!${cancel}) throw error })
      await command
    `
      )
      const child = spawn('script', ['-qec', `"${process.execPath}" "${fixture}"`, '/dev/null'], {
        cwd,
        stdio: ['pipe', 'pipe', 'pipe'],
      })
      const closed = once(child, 'close')
      let output = ''
      let replied = false
      child.stdout.on('data', (chunk: Buffer) => {
        output += chunk.toString()
        if (!replied && output.includes('Fixture prompt: ')) {
          replied = true
          if (cancel) child.stdin.write('continue\n')
          else child.stdin.end('continue\n')
        }
      })
      child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()))
      try {
        if (cancel) {
          await waitFor(
            () => existsSync(join(cwd, 'worker-ready')),
            'The prompt did not start its worker'
          )
          process.kill(readFixturePid(join(cwd, 'supervisor')), 'SIGTERM')
        }
        assert.deepEqual(
          await Promise.race([closed, delay(2500, 'pending', { ref: false })]),
          [0, null],
          output
        )
        assert.include(output, 'Fixture prompt received the answer')
        if (cancel)
          assert.isTrue(
            existsSync(join(cwd, 'worker-terminated')),
            'Installer grandchild received SIGTERM'
          )
      } finally {
        child.stdin.end()
        if (child.exitCode === null && child.signalCode === null) child.kill()
        await closed
      }
    }
  ).skip(
    process.platform !== 'linux' || spawnSync('script', ['--version']).status !== 0,
    'Requires util-linux script'
  )
}
