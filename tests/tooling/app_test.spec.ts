import { test } from '@japa/runner'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chmodSync, cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { type RequestListener, createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { delimiter, dirname, join } from 'node:path'
import { testApp, waitForUrl } from '../../src/app_test.ts'
import { processRunner } from '../../src/command_runner.ts'
import { exactly } from '../helpers/exact_message.ts'
import { fakeRunner } from '../helpers/fake_runner.ts'
import { AppTestWorld, appFiles, writeFiles } from '../helpers/app_fixture.ts'

function writeApp(
  root: string,
  devDependencies: Record<string, string> = {},
  extra = {},
  kit = 'inertia-react'
) {
  writeFiles(join(root, 'apps', kit), {
    ...appFiles(kit),
    'package.json': `${JSON.stringify(
      {
        name: 'app',
        scripts: { test: 'node ace test', lint: 'eslint .', build: 'node ace build' },
        devDependencies,
      },
      null,
      2
    )}\n`,
    '.env.example': 'APP_KEY=\n',
    'node_modules/stale/index.js': 'not copied\n',
    ...extra,
  })
}

function snapshot(folder: string): string {
  const files = (directory: string, prefix = ''): string[] =>
    readdirSync(join(directory, prefix), { withFileTypes: true }).flatMap((entry) => {
      const path = join(prefix, entry.name)
      return entry.isDirectory() ? files(directory, path) : [path]
    })
  return files(folder)
    .sort()
    .map((path) => `${path}:${readFileSync(join(folder, path), 'utf8')}`)
    .join('\n')
}

async function localServer(listener: RequestListener) {
  const server = createServer(listener)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return {
    port: (server.address() as AddressInfo).port,
    close() {
      server.close()
      server.closeAllConnections()
    },
  }
}

test.group('Vite readiness', () => {
  test('times out even when an accepted request never receives headers', async ({ assert }) => {
    let handled = false
    const server = await localServer(() => {
      handled = true
    })
    const url = `http://127.0.0.1:${server.port}/@vite/client`
    const watchdog = new AbortController()
    try {
      await assert.rejects(
        () =>
          Promise.race([
            waitForUrl(url, 150),
            delay(1_500, undefined, { signal: watchdog.signal }).then(() => {
              throw new Error('Test watchdog fired before the readiness deadline')
            }),
          ]),
        exactly(`${url} did not answer within 0.15s`)
      )
      assert.isTrue(handled)
    } finally {
      watchdog.abort()
      server.close()
    }
  })
})

test.group('test:app', (group) => {
  let world: AppTestWorld
  group.each.setup(() => {
    world = new AppTestWorld()
    return () => world.cleanup()
  })

  for (const kit of ['inertia-react', 'inertia-vue']) {
    test(`runs the ${kit} browser sequence in a copy and deletes it`, async ({ assert }) => {
      writeApp(world.sandboxRoot, { '@japa/browser-client': '^2.0.0' }, {}, kit)
      const source = join(world.sandboxRoot, 'apps', kit)
      const before = snapshot(source)
      const fake = fakeRunner()
      const waited: string[] = []

      await testApp({
        root: world.sandboxRoot,
        kit,
        installBrowsers: true,
        runner: fake.runner,
        waitForUrl: async (url) => {
          waited.push(url)
        },
        playwrightCli: (app) => join(app, 'playwright/cli.js'),
        log: () => {},
      })

      const app = fake.calls[0].cwd
      assert.deepEqual(
        fake.calls.map((call) => [call.command, ...call.args].join(' ')),
        [
          'pnpm install --frozen-lockfile',
          'pnpm exec node ace generate:key --force',
          'pnpm exec node ace codegen',
          'pnpm exec node ace migration:run --force',
          'pnpm lint',
          'pnpm build',
          `node ${join(app, 'playwright/cli.js')} install --with-deps chromium`,
          'pnpm test',
        ]
      )
      assert.isTrue(fake.calls.every((call) => call.cwd === app))
      assert.lengthOf(fake.started, 1)
      assert.include(fake.started[0], '/vite_server.mjs 5173 /@starter-runner/')
      assert.deepEqual(fake.stopped, fake.started)
      assert.lengthOf(waited, 1)
      assert.include(waited[0], 'http://127.0.0.1:5173/@starter-runner/')
      assert.isTrue(fake.started[0].endsWith(new URL(waited[0]).pathname))
      assert.isFalse(existsSync(app))
      assert.equal(snapshot(source), before)
    })
  }

  test('passes PostgreSQL credentials only to test migrations and tests', async ({ assert }) => {
    writeApp(world.sandboxRoot, { '@japa/browser-client': '^2.0.0' }, {}, 'api')
    const fake = fakeRunner()
    const database = {
      DB_CONNECTION: 'postgres',
      DB_HOST: '127.0.0.1',
      DB_PORT: '55436',
      DB_USER: 'starter',
      DB_PASSWORD: 'starter',
      DB_DATABASE: 'starter_api',
      DB_TEST_DATABASE: 'starter_api_test',
    }
    const options = {
      root: world.sandboxRoot,
      kit: 'api',
      installBrowsers: true,
      waitForUrl: async () => {},
      playwrightCli: () => '/playwright/cli.js',
      log: () => {},
    }
    await testApp({ ...options, database, runner: fake.runner })
    const migration = fake.calls.find(({ args }) => args.includes('migration:run'))
    const suites = fake.calls.filter(({ args }) => ['test', 'test:session'].includes(args[0]))
    assert.deepEqual(
      suites.map(({ args }) => args),
      [['test'], ['test:session'], ['test', '--files=tests/functional/admission.spec.ts']]
    )
    assert.include(migration?.env, { ...database, NODE_ENV: 'test' })
    assert.include(suites[0].env, database)
    assert.notProperty(suites[0].env, 'ACCOUNT_KIT_ADMISSION_DOMAINS')
    assert.notProperty(suites[0].env, 'ACCOUNT_KIT_AUTH_STRATEGY')
    assert.include(suites[1].env, {
      ...database,
      ACCOUNT_KIT_AUTH_STRATEGY: 'session',
      SESSION_DRIVER: 'database',
    })
    assert.notProperty(suites[1].env, 'ACCOUNT_KIT_ADMISSION_DOMAINS')
    assert.include(suites[2].env, {
      ...database,
      ACCOUNT_KIT_ADMISSION_DOMAINS: 'example.test',
    })
    for (const { env } of fake.calls.filter(
      (call) => call !== migration && !suites.includes(call)
    )) {
      for (const key of Object.keys(database)) assert.notProperty(env, key)
    }
    const browserInstall = fake.calls.find(({ args }) => args.includes('--with-deps'))
    assert.isTrue(browserInstall?.interactive)

    const unsafe = fakeRunner()
    await assert.rejects(
      () =>
        testApp({
          ...options,
          runner: unsafe.runner,
          database: { ...database, DB_TEST_DATABASE: database.DB_DATABASE },
        }),
      exactly('PostgreSQL app checks require distinct DB_DATABASE and DB_TEST_DATABASE')
    )
    assert.lengthOf(unsafe.calls, 0)
  })

  test('requires a passing summary from the domain run even when both strategies pass', async ({
    assert,
  }) => {
    writeApp(world.sandboxRoot, {}, {}, 'api')
    for (const last of ['', 'Tests  0 passed (0)\n', 'Tests  1 passed, 1 skipped (2)\n']) {
      const { runner } = fakeRunner()
      const run = runner.run
      const summaries = ['Tests  5 passed (5)\n', 'Tests  2 passed (2)\n', last]
      runner.run = async (command, args, settings) => {
        if (settings.onOutput) settings.onOutput(summaries.shift()!)
        else await run(command, args, settings)
      }
      await assert.rejects(
        () =>
          testApp({
            root: world.sandboxRoot,
            kit: 'api',
            installBrowsers: false,
            runner,
            waitForUrl: async () => {},
            log: () => {},
            onTestOutput: () => {},
          }),
        exactly('Incomplete test results for pnpm test --files=tests/functional/admission.spec.ts')
      )
      assert.isEmpty(summaries)
    }
  })

  test('standalone app checks reject incomplete results even when the command succeeds', async ({
    assert,
  }) => {
    writeApp(world.sandboxRoot)
    for (const summary of [
      'Tests  1 passed, 1 skipped (2)\n',
      'Tests  1 passed, 1 todo (2)\n',
      'Tests  0 passed (0)\n',
      '',
    ]) {
      const { runner } = fakeRunner()
      const run = runner.run
      runner.run = async (command, args, settings) => {
        if (args[0] === 'test') settings.onOutput?.(summary)
        else await run(command, args, settings)
      }
      await assert.rejects(
        () =>
          testApp({
            root: world.sandboxRoot,
            kit: 'inertia-react',
            installBrowsers: false,
            runner,
            waitForUrl: async () => {},
            log: () => {},
          }),
        exactly('Incomplete test results for pnpm test')
      )
      assert.deepEqual(readdirSync(join(world.sandboxRoot, 'tmp/test-app')), [])
    }
  })

  test('keeps release matrix copies isolated from ambient PostgreSQL settings', async ({
    assert,
  }) => {
    writeApp(world.sandboxRoot, {}, {}, 'api')
    const fake = fakeRunner()
    const original = process.env.DB_CONNECTION
    process.env.DB_CONNECTION = 'postgres'
    try {
      await testApp({
        root: world.sandboxRoot,
        kit: 'api',
        installBrowsers: false,
        runner: fake.runner,
        waitForUrl: async () => {},
        log: () => {},
      })
      for (const call of fake.calls) {
        assert.notEqual(call.env.DB_CONNECTION, 'postgres')
      }
    } finally {
      if (original === undefined) delete process.env.DB_CONNECTION
      else process.env.DB_CONNECTION = original
    }
  })

  test('stops Vite and removes the app copy when interrupted during readiness', async ({
    assert,
  }) => {
    writeApp(world.sandboxRoot, { '@japa/browser-client': '^2.0.0' })
    const fake = fakeRunner()
    const controller = new AbortController()
    const probing = Promise.withResolvers<void>()
    const appCheck = testApp({
      root: world.sandboxRoot,
      kit: 'inertia-react',
      installBrowsers: false,
      runner: fake.runner,
      signal: controller.signal,
      waitForUrl: async (_url, _timeout, options) => {
        probing.resolve()
        await new Promise<void>((_resolve, reject) => {
          const signal = options?.signal
          signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
        })
      },
      log: () => {},
    })

    await probing.promise
    controller.abort(new Error('App check interrupted'))
    await assert.rejects(() => appCheck, exactly('App check interrupted'))
    assert.lengthOf(fake.started, 1)
    assert.deepEqual(fake.stopped, ['running commands', ...fake.started])
    assert.isFalse(fake.calls.some(({ args }) => args.includes('test')))
    assert.isFalse(existsSync(fake.calls[0].cwd))
  })

  test('reports interruption during Vite cleanup after removing the app copy', async ({
    assert,
  }) => {
    writeApp(world.sandboxRoot, { '@japa/browser-client': '^2.0.0' })
    const fake = fakeRunner()
    const controller = new AbortController()
    const stopping = Promise.withResolvers<void>()
    const finishStop = Promise.withResolvers<void>()
    const appCheck = testApp({
      root: world.sandboxRoot,
      kit: 'inertia-react',
      installBrowsers: false,
      runner: {
        ...fake.runner,
        start(...args) {
          const process = fake.runner.start(...args)
          return {
            ...process,
            async stop() {
              stopping.resolve()
              await finishStop.promise
              await process.stop()
            },
          }
        },
      },
      signal: controller.signal,
      waitForUrl: async () => {},
      log: () => {},
    })

    await stopping.promise
    controller.abort(new Error('App check interrupted'))
    finishStop.resolve()
    await assert.rejects(() => appCheck, exactly('App check interrupted'))
    assert.deepEqual(fake.stopped, fake.started)
    assert.isFalse(existsSync(fake.calls[0].cwd))
  })

  test('stops the app command and removes its copy after a CLI hangup', async ({ assert }) => {
    writeApp(world.sandboxRoot, {}, {}, 'api')
    const stopped = join(world.directory, 'stopped')
    const release = join(world.directory, 'release')
    const released = join(world.directory, 'released')
    const fakePnpm = join(world.sandboxRoot, 'commands', 'pnpm')
    cpSync(new URL('../../src/', import.meta.url), join(world.sandboxRoot, 'src'), {
      recursive: true,
    })
    writeFiles(world.sandboxRoot, {
      'package.json': '{"type":"module"}\n',
      'tsconfig.json': '{"compilerOptions":{"rewriteRelativeImportExtensions":true}}\n',
      'bin/test_app.ts': readFileSync(new URL('../../bin/test_app.ts', import.meta.url)),
      'commands/pnpm': [
        '#!/usr/bin/env node',
        "import { existsSync, writeFileSync } from 'node:fs'",
        `process.once('SIGTERM', () => { writeFileSync(${JSON.stringify(stopped)}, ''); process.exit(0) })`,
        `setInterval(() => {
          if (!existsSync(${JSON.stringify(release)})) return
          writeFileSync(${JSON.stringify(released)}, '')
          process.exit(0)
        }, 20)`,
        'setTimeout(() => process.exit(1), 8000)',
        "console.log('Fixture app command is ready')",
      ].join('\n'),
    })
    chmodSync(fakePnpm, 0o755)
    const child = spawn(
      process.execPath,
      [
        '--import',
        import.meta.resolve('@poppinss/ts-exec'),
        'bin/test_app.ts',
        '--kit',
        'api',
        '--sqlite',
      ],
      {
        cwd: world.sandboxRoot,
        env: {
          ...process.env,
          PATH: [dirname(fakePnpm), dirname(process.execPath), process.env.PATH].join(delimiter),
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    )
    const ready = Promise.withResolvers<void>()
    let output = ''
    let errors = ''
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString('utf8')
      if (output.includes('Fixture app command is ready')) ready.resolve()
    })
    child.stderr.on('data', (chunk: Buffer) => {
      errors += chunk.toString('utf8')
    })
    const closed = once(child, 'close')
    try {
      await Promise.race([
        ready.promise,
        closed.then(() => {
          throw new Error(
            `App check exited before the fixture command was ready\n${output}${errors}`
          )
        }),
      ])
      assert.isTrue(child.kill('SIGHUP'))
      assert.deepEqual(await closed, [1, null])
      assert.isTrue(existsSync(stopped), 'The running command received SIGTERM')
      assert.deepEqual(readdirSync(join(world.sandboxRoot, 'tmp/test-app')), [])
    } finally {
      writeFileSync(release, '')
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM')
      await closed
      for (
        let attempt = 0;
        attempt < 50 && !existsSync(stopped) && !existsSync(released);
        attempt++
      ) {
        await delay(20)
      }
    }
  }).skip(process.platform === 'win32', 'SIGHUP requires a POSIX host')

  test('keeps overlapping copies private and removes only owned files', async ({ assert }) => {
    writeApp(world.sandboxRoot)
    const copies = join(world.sandboxRoot, 'tmp/test-app')
    const options = {
      root: world.sandboxRoot,
      kit: 'inertia-react',
      installBrowsers: false,
      waitForUrl: async () => {},
      log: () => {},
    }
    const firstRunner = fakeRunner().runner
    const second = fakeRunner()
    const firstCopy = Promise.withResolvers<string>()
    const resume = Promise.withResolvers<void>()
    const first = testApp({
      ...options,
      runner: {
        ...firstRunner,
        async run(command, args, commandOptions) {
          if (args[0] === 'install') {
            firstCopy.resolve(commandOptions.cwd)
            await resume.promise
            assert.isTrue(existsSync(join(commandOptions.cwd, '.env.example')))
          }
          await firstRunner.run(command, args, commandOptions)
        },
      },
    })
    try {
      const ownedByFirst = await Promise.race([
        firstCopy.promise,
        first.then(() => {
          throw new Error('The first runner finished before reaching install')
        }),
      ])
      await testApp({ ...options, runner: second.runner })
      const ownedBySecond = second.calls[0].cwd
      assert.notEqual(ownedBySecond, ownedByFirst)
      assert.isTrue(existsSync(join(ownedByFirst, 'package.json')))
      assert.isFalse(existsSync(ownedBySecond))
    } finally {
      resume.resolve()
      await first
    }
    assert.deepEqual(readdirSync(copies), [])
  })

  test('reports an occupied Vite port before starting browser tests', async ({ assert }) => {
    writeApp(world.sandboxRoot, { '@japa/browser-client': '^2.0.0' })
    const fake = fakeRunner()
    // Exercise the real child launcher without installing the starter's dependencies in this test.
    const viteFixture = `
      import { createServer as createHttpServer } from 'node:http'
      export async function createServer({ server: options, plugins }) {
        const server = createHttpServer()
        for (const plugin of plugins) {
          plugin.configureServer({ middlewares: { use: (handler) => server.on('request', handler) } })
        }
        return {
          listen() {
            return new Promise((resolve, reject) => {
              server.once('error', reject)
              server.listen(options.port, options.host, resolve)
            })
          },
          close() { server.close() },
        }
      }
    `
    const stale = await localServer((_request, response) => response.end('stale server'))
    try {
      await assert.rejects(
        () =>
          testApp({
            root: world.sandboxRoot,
            kit: 'inertia-react',
            installBrowsers: false,
            vitePort: stale.port,
            waitForUrl,
            runner: {
              ...processRunner({ stream: false }),
              async run(command, args, options) {
                await fake.runner.run(command, args, options)
                if (args[0] === 'install') {
                  writeFiles(join(options.cwd, 'node_modules/vite'), {
                    'package.json': JSON.stringify({ type: 'module', main: 'index.js' }),
                    'index.js': viteFixture,
                  })
                }
              },
            },
            log: () => {},
          }),
        new RegExp(`EADDRINUSE: address already in use 127.0.0.1:${stale.port}`)
      )
      assert.isFalse(fake.calls.some((call) => call.args[0] === 'test'))
      assert.deepEqual(readdirSync(join(world.sandboxRoot, 'tmp/test-app')), [])
    } finally {
      stale.close()
    }
  })

  test('uses the checked-in lockfile when the app has vendor/', async ({ assert }) => {
    writeApp(world.sandboxRoot, {}, { 'vendor/kevinjohn-adonisjs-account-kit.tgz': 'archive' })
    const fake = fakeRunner()
    await testApp({
      root: world.sandboxRoot,
      kit: 'inertia-react',
      installBrowsers: false,
      runner: fake.runner,
      waitForUrl: async () => {},
      log: () => {},
    })
    assert.equal(fake.calls[0].args.join(' '), 'install --frozen-lockfile')
    assert.deepEqual(fake.started, [])
  })

  test('installs RC tarballs and uses generated browser assets only in the private copy', async ({
    assert,
  }) => {
    const packageName = '@kevinjohn/adonisjs-origin-guard'
    const archive = join(world.directory, 'candidate.tgz')
    const source = join(world.sandboxRoot, 'apps/inertia-react')
    writeApp(world.sandboxRoot, { '@japa/browser-client': '^2.0.0' })
    const manifestPath = join(source, 'package.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    manifest.dependencies = { [packageName]: 'https://example.test/pinned.tgz' }
    writeFileSync(manifestPath, JSON.stringify(manifest))
    const before = snapshot(source)
    const fake = fakeRunner()
    await testApp({
      root: world.sandboxRoot,
      kit: 'inertia-react',
      installBrowsers: false,
      productionAssets: true,
      candidates: new Map([[packageName, archive]]),
      runner: {
        ...fake.runner,
        async run(command, args, options) {
          if (args[0] === 'install') {
            const installed = JSON.parse(readFileSync(join(options.cwd, 'package.json'), 'utf8'))
            assert.equal(installed.dependencies[packageName], `file:${archive}`)
            assert.deepEqual(args, ['install', '--no-frozen-lockfile'])
          }
          if (args[0] === 'build') {
            writeFiles(join(options.cwd, 'build/public/assets'), {
              '.vite/manifest.json': '{}',
              'main.js': 'compiled output',
            })
          }
          if (args[0] === 'test') {
            assert.equal(options.env.E2E_PRODUCTION_ASSETS, '1')
            assert.equal(
              readFileSync(join(options.cwd, 'public/assets/main.js'), 'utf8'),
              'compiled output'
            )
          }
          await fake.runner.run(command, args, options)
        },
      },
      waitForUrl,
      log: () => {},
    })
    assert.deepEqual(fake.started, [])
    assert.equal(snapshot(source), before)
  })

  test('stops Vite and deletes the copy after a failing step', async ({ assert }) => {
    writeApp(world.sandboxRoot, { '@japa/browser-client': '^2.0.0' })
    const fake = fakeRunner()
    const failing = {
      ...fake.runner,
      async run(command: string, args: string[], options: any) {
        await fake.runner.run(command, args, options)
        if (args[0] === 'test') throw new Error('tests failed')
      },
    }
    await assert.rejects(
      () =>
        testApp({
          root: world.sandboxRoot,
          kit: 'inertia-react',
          installBrowsers: false,
          runner: failing,
          waitForUrl: async () => {},
          log: () => {},
        }),
      exactly('tests failed')
    )
    assert.deepEqual(fake.stopped, fake.started)
    assert.lengthOf(fake.started, 1)
    assert.deepEqual(readdirSync(join(world.sandboxRoot, 'tmp/test-app')), [])
  })

  test('retains a browser test failure when stopping Vite also fails', async ({ assert }) => {
    writeApp(world.sandboxRoot, { '@japa/browser-client': '^2.0.0' })
    const fake = fakeRunner()
    const testFailure = new Error('browser tests failed')
    const cleanupFailure = new Error('Vite could not stop')
    const failure = await testApp({
      root: world.sandboxRoot,
      kit: 'inertia-react',
      installBrowsers: false,
      runner: {
        ...fake.runner,
        async run(command, args, options) {
          if (args[0] === 'test') throw testFailure
          await fake.runner.run(command, args, options)
        },
        start() {
          return {
            exited: new Promise(() => {}),
            async stop() {
              throw cleanupFailure
            },
          }
        },
      },
      waitForUrl: async () => {},
      log: () => {},
    }).catch((error: unknown) => error)
    if (!(failure instanceof AggregateError))
      throw new Error('Expected both failures', { cause: failure })
    assert.deepEqual(failure.errors, [testFailure, cleanupFailure])
    assert.deepEqual(readdirSync(join(world.sandboxRoot, 'tmp/test-app')), [])
  })

  test('refuses an unknown kit before touching any folder', async ({ assert }) => {
    writeApp(world.sandboxRoot)
    await assert.rejects(
      () =>
        testApp({
          root: world.sandboxRoot,
          kit: '../../apps/inertia-react',
          installBrowsers: false,
          runner: fakeRunner().runner,
          waitForUrl: async () => {},
          log: () => {},
        }),
      exactly('Unknown kit ../../apps/inertia-react')
    )
    assert.isTrue(existsSync(join(world.sandboxRoot, 'apps/inertia-react/package.json')))
  })

  test('deletes a partial copy when copying fails', async ({ assert }) => {
    writeApp(world.sandboxRoot)
    const unreadable = join(world.sandboxRoot, 'apps/inertia-react/zz-unreadable.ts')
    writeFileSync(unreadable, 'x\n')
    chmodSync(unreadable, 0o000)
    try {
      const failure = await testApp({
        root: world.sandboxRoot,
        kit: 'inertia-react',
        installBrowsers: false,
        runner: fakeRunner().runner,
        waitForUrl: async () => {},
        log: () => {},
      }).then(
        () => undefined,
        (error: unknown) => error
      )
      assert.instanceOf(failure, Error)
      assert.isTrue(['EACCES', 'EPERM'].includes((failure as NodeJS.ErrnoException).code ?? ''))
    } finally {
      chmodSync(unreadable, 0o644)
    }
    assert.deepEqual(readdirSync(join(world.sandboxRoot, 'tmp/test-app')), [])
  })

  test('refuses an app without pnpm-workspace.yaml before installing', async ({ assert }) => {
    writeApp(world.sandboxRoot, {}, { 'pnpm-workspace.yaml': null })
    const fake = fakeRunner()
    await assert.rejects(
      () =>
        testApp({
          root: world.sandboxRoot,
          kit: 'inertia-react',
          installBrowsers: false,
          runner: fake.runner,
          waitForUrl: async () => {},
          log: () => {},
        }),
      /^inertia-react has no pnpm-workspace.yaml/
    )
    assert.deepEqual(fake.calls, [])
    assert.deepEqual(readdirSync(join(world.sandboxRoot, 'tmp/test-app')), [])
  })

  test('runs only the checked-in app and does not mutate its source', async ({ assert }) => {
    writeApp(
      world.sandboxRoot,
      {},
      {
        'app.ts': 'export const app = true\n',
        '.env.local': 'DB_CONNECTION=postgres\nDB_DATABASE=development\n',
        '.env.test': 'SESSION_DRIVER=memory\n',
      },
      'api'
    )
    const source = join(world.sandboxRoot, 'apps/api')
    const before = snapshot(source)
    const fake = fakeRunner()
    await testApp({
      root: world.sandboxRoot,
      kit: 'api',
      installBrowsers: false,
      runner: {
        ...fake.runner,
        async run(command, args, options) {
          assert.isFalse(existsSync(join(options.cwd, '.env.local')))
          assert.isTrue(existsSync(join(options.cwd, '.env.test')))
          await fake.runner.run(command, args, options)
        },
      },
      waitForUrl: async () => {},
      log: () => {},
    })
    assert.include(fake.calls[0].cwd, join(world.sandboxRoot, 'tmp/test-app/api-'))
    assert.isTrue(fake.calls[0].args.includes('--frozen-lockfile'))
    assert.equal(snapshot(source), before)
  })

  test('removes the app copy when an install command fails', async ({ assert }) => {
    writeApp(world.sandboxRoot)
    const fake = fakeRunner()
    const failing = {
      ...fake.runner,
      async run() {
        throw new Error('install failed')
      },
    }
    await assert.rejects(
      () =>
        testApp({
          root: world.sandboxRoot,
          kit: 'inertia-react',
          installBrowsers: false,
          runner: failing,
          waitForUrl: async () => {},
          log: () => {},
        }),
      exactly('install failed')
    )
    assert.deepEqual(readdirSync(join(world.sandboxRoot, 'tmp/test-app')), [])
    assert.deepEqual(fake.started, [])
  })

  test('removes the app copy when Playwright browser installation fails', async ({ assert }) => {
    writeApp(world.sandboxRoot, { '@japa/browser-client': '^2.0.0' })
    const fake = fakeRunner()
    const failing = {
      ...fake.runner,
      async run(command: string, args: string[], options: any) {
        if (command === 'node') throw new Error('browser install failed')
        await fake.runner.run(command, args, options)
      },
    }
    await assert.rejects(
      () =>
        testApp({
          root: world.sandboxRoot,
          kit: 'inertia-react',
          installBrowsers: true,
          runner: failing,
          waitForUrl: async () => {},
          playwrightCli: () => '/playwright/cli.js',
          log: () => {},
        }),
      exactly('browser install failed')
    )
    assert.deepEqual(fake.started, [])
    assert.deepEqual(readdirSync(join(world.sandboxRoot, 'tmp/test-app')), [])
  })
})
