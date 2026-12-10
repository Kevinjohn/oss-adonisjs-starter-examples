import { parseArgs } from 'node:util'
import { testApp, waitForUrl } from '../src/app_test.ts'
import { SANDBOX_ROOT, runCli } from '../src/cli.ts'
import { processRunner } from '../src/command_runner.ts'
import { SandboxError } from '../src/errors.ts'
import { parsePort } from '../src/test_ports.ts'

/**
 * pnpm test:app --kit <kit> [--install-browsers] [--production-assets]
 *                           [--port <port>] [--vite-port <port>]
 */
runCli(async () => {
  const { values } = parseArgs({
    options: {
      'kit': { type: 'string' },
      'install-browsers': { type: 'boolean', default: false },
      'production-assets': { type: 'boolean', default: false },
      'port': { type: 'string' },
      'vite-port': { type: 'string' },
    },
  })
  if (!values.kit) throw new SandboxError('Pass --kit <kit>')
  const runner = processRunner({ stream: true })
  const controller = new AbortController()
  let stopping: Promise<void> | undefined
  const stop = () => {
    if (controller.signal.aborted) return
    controller.abort(new SandboxError('App check interrupted'))
    stopping = runner.stopRunning()
    // The finally block awaits the stop and reports failures.
    void stopping.catch(() => {})
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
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
      waitForUrl,
      log: (line) => console.log(line),
    })
    return true
  } finally {
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
    await stopping
  }
})
