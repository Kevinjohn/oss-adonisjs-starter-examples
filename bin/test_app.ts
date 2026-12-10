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
  await testApp({
    root: SANDBOX_ROOT,
    kit: values.kit,
    installBrowsers: values['install-browsers'],
    productionAssets: values['production-assets'],
    port: parsePort(values.port, '--port'),
    vitePort: parsePort(values['vite-port'], '--vite-port'),
    runner: processRunner({ stream: true }),
    waitForUrl,
    log: (line) => console.log(line),
  })
  return true
})
