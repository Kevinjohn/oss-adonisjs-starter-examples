import { parseArgs } from 'node:util'
import { testApp, waitForUrl } from '../src/app_test.ts'
import { SANDBOX_ROOT, runCli } from '../src/cli.ts'
import { processRunner } from '../src/command_runner.ts'
import { SandboxError } from '../src/errors.ts'
import { parsePort } from '../src/test_ports.ts'

/**
 * pnpm test:app --kit <kit> [--install-browsers] [--production-assets]
 *                           [--port <port>] [--vite-port <port>] [--sqlite]
 */
runCli(async () => {
  const { values } = parseArgs({
    options: {
      'kit': { type: 'string' },
      'install-browsers': { type: 'boolean', default: false },
      'production-assets': { type: 'boolean', default: false },
      'port': { type: 'string' },
      'vite-port': { type: 'string' },
      'sqlite': { type: 'boolean', default: false },
    },
  })
  if (!values.kit) throw new SandboxError('Pass --kit <kit>')
  const runner = processRunner({ stream: true, commandGroups: true })
  const controller = new AbortController()
  const stop = () => controller.abort(new SandboxError('App check interrupted'))
  const database = values.sqlite
    ? { DB_CONNECTION: 'sqlite' }
    : {
        DB_CONNECTION: process.env.DB_CONNECTION,
        DB_HOST: process.env.DB_HOST,
        DB_PORT: process.env.DB_PORT,
        DB_USER: process.env.DB_USER,
        DB_PASSWORD: process.env.DB_PASSWORD,
        DB_DATABASE: process.env.DB_DATABASE,
        DB_TEST_DATABASE: process.env.DB_TEST_DATABASE,
      }
  const interrupts = ['SIGHUP', 'SIGINT', 'SIGTERM'] as const
  for (const signal of interrupts) process.on(signal, stop)
  try {
    await testApp({
      root: SANDBOX_ROOT,
      kit: values.kit,
      installBrowsers: values['install-browsers'],
      productionAssets: values['production-assets'],
      port: parsePort(values.port, '--port'),
      vitePort: parsePort(values['vite-port'], '--vite-port'),
      runner,
      signal: controller.signal,
      database,
      waitForUrl,
      log: (line) => console.log(line),
    })
    return true
  } finally {
    for (const signal of interrupts) process.off(signal, stop)
  }
})
