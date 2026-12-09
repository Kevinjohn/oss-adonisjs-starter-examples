import { parseArgs } from 'node:util'
import { SANDBOX_ROOT, runCli } from '../src/cli.ts'
import { processRunner } from '../src/command_runner.ts'
import { testStarter } from '../src/starter_test.ts'

/**
 * pnpm test:starter [--source <create-adonisjs kit source>]
 */
runCli(async () => {
  const { values } = parseArgs({ options: { source: { type: 'string' } } })
  await testStarter({
    root: SANDBOX_ROOT,
    source: values.source,
    runner: processRunner({ stream: true }),
    log: (line) => console.log(line),
  })
  return true
})
