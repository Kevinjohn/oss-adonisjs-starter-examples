import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { testApp, waitForUrl } from '../src/app_test.ts'
import { SANDBOX_ROOT, runCli } from '../src/cli.ts'
import { processRunner } from '../src/command_runner.ts'
import { type E2eCheck, parseE2eArgs, runE2eMatrix } from '../src/e2e_matrix.ts'
import { SUPPORTED_KITS } from '../src/kits.ts'
import {
  type ReleaseCandidates,
  candidateRepositories,
  packReleaseCandidates,
} from '../src/release_candidates.ts'
import { STARTER, testStarter } from '../src/starter_test.ts'

runCli(async () => {
  const { packagesDir, installBrowsers, failFast, port } = parseE2eArgs(process.argv.slice(2))
  const root = SANDBOX_ROOT
  const runner = processRunner({ stream: true })
  const log = (line: string) => console.log(line)
  const packed = packagesDir ? mkdtempSync(join(tmpdir(), 'starter-candidates-')) : undefined
  const cleanUp = () => {
    if (packed) rmSync(packed, { recursive: true, force: true })
  }
  process.once('exit', cleanUp)
  try {
    let candidates: ReleaseCandidates | undefined
    if (packed && packagesDir) {
      candidates = await packReleaseCandidates({
        repositories: candidateRepositories(root, STARTER),
        packagesDir,
        output: packed,
        runner,
        log,
      })
    }

    const checks: E2eCheck[] = SUPPORTED_KITS.map((kit) => ({
      name: kit,
      browser: kit !== 'api',
      run: (observers) =>
        testApp({
          root,
          kit,
          installBrowsers,
          port,
          productionAssets: true,
          candidates,
          runner,
          waitForUrl,
          log,
          ...observers,
        }),
    }))
    checks.push({
      name: STARTER,
      run: ({ onTestOutput }) => testStarter({ root, candidates, runner, log, onTestOutput }),
    })
    return await runE2eMatrix(checks, { failFast, log, table: (rows) => console.table(rows) })
  } finally {
    process.off('exit', cleanUp)
    cleanUp()
  }
})
