import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { testApp, waitForUrl } from '../src/app_test.ts'
import { SANDBOX_ROOT, runCli } from '../src/cli.ts'
import { processRunner } from '../src/command_runner.ts'
import {
  type E2eCheck,
  type E2eEvidenceTarget,
  parseE2eArgs,
  runE2eMatrix,
} from '../src/e2e_matrix.ts'
import { readPreparedArchives } from '../src/archive_candidates.ts'
import { SUPPORTED_KITS } from '../src/kits.ts'
import {
  type ReleaseCandidates,
  candidateRepositories,
  packReleaseCandidates,
} from '../src/release_candidates.ts'
import { STARTER, testStarter } from '../src/starter_test.ts'

runCli(async () => {
  const {
    packagesDir,
    archives: archiveManifest,
    evidence,
    installBrowsers,
    failFast,
    port,
  } = parseE2eArgs(process.argv.slice(2))
  if (archiveManifest && !evidence) throw new Error('--evidence is required with --archives')
  if (archiveManifest && failFast)
    throw new Error('--fail-fast cannot omit required archive targets')
  const root = SANDBOX_ROOT
  const runner = processRunner({ stream: true })
  const log = (line: string) => console.log(line)
  const packed = packagesDir ? mkdtempSync(join(tmpdir(), 'starter-candidates-')) : undefined
  const sources = [...SUPPORTED_KITS.map((kit) => join(root, 'apps', kit)), join(root, STARTER)]
  const sourceFiles = sources.flatMap((directory) =>
    ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml'].map((file) => join(directory, file))
  )
  const sourceSnapshot = new Map(
    sourceFiles
      .filter((path) => existsSync(path))
      .map((path) => [path, createHash('sha256').update(readFileSync(path)).digest('hex')])
  )
  const evidencePath = evidence
  if (evidencePath && existsSync(evidencePath)) {
    throw new Error(`Evidence output already exists: ${evidencePath}`)
  }
  const cleanUp = () => {
    if (packed) rmSync(packed, { recursive: true, force: true })
  }
  process.once('exit', cleanUp)
  try {
    let candidates: ReleaseCandidates | undefined
    let candidateArchives: Awaited<ReturnType<typeof readPreparedArchives>>['archives'] | undefined
    if (packed && packagesDir) {
      candidates = await packReleaseCandidates({
        repositories: candidateRepositories(root, STARTER),
        packagesDir,
        output: packed,
        runner,
        log,
      })
    }
    if (archiveManifest) {
      const prepared = await readPreparedArchives({
        path: archiveManifest,
        repositories: candidateRepositories(root, STARTER),
        runner,
      })
      candidates = prepared.candidates
      candidateArchives = prepared.archives
      const protectedPaths = [
        archiveManifest,
        ...sourceFiles,
        ...prepared.archives.map(({ path }) => path),
      ].map((path) => resolve(path))
      if (protectedPaths.includes(resolve(evidencePath!))) {
        throw new Error(
          'Evidence output must be a new path separate from the manifest, archives and source files'
        )
      }
    }

    const checks: E2eCheck[] = SUPPORTED_KITS.map((kit) => ({
      name: candidateArchives ? `apps/${kit}` : kit,
      browser: kit !== 'api',
      run: (observers) =>
        testApp({
          root,
          kit,
          installBrowsers,
          port,
          productionAssets: true,
          candidates,
          candidateArchives,
          runner,
          waitForUrl,
          log,
          ...observers,
        }),
    }))
    checks.push({
      name: STARTER,
      run: ({ onTestOutput }) =>
        testStarter({ root, candidates, candidateArchives, runner, log, onTestOutput }),
    })
    const targets: E2eEvidenceTarget[] = []
    const passed = await runE2eMatrix(checks, {
      failFast: candidateArchives ? false : failFast,
      log,
      table: (rows) => console.table(rows),
      evidence: candidateArchives ? (target) => targets.push(target) : undefined,
    })
    if (candidateArchives) {
      const requiredTargets = [...SUPPORTED_KITS.map((kit) => `apps/${kit}`), STARTER]
      if (
        !passed ||
        targets.length !== requiredTargets.length ||
        requiredTargets.some((target) => !targets.some((item) => item.target === target))
      ) {
        throw new Error('Archive matrix did not pass every required target')
      }
      const exercised = new Set(targets.flatMap((target) => Object.keys(target.archives)))
      const missing = candidateArchives
        .map(({ name }) => name)
        .filter((name) => !exercised.has(name))
      if (missing.length)
        throw new Error(`Release archives were not exercised: ${missing.join(', ')}`)
      const changed = [...sourceSnapshot].filter(
        ([path, digest]) =>
          !existsSync(path) ||
          createHash('sha256').update(readFileSync(path)).digest('hex') !== digest
      )
      if (changed.length)
        throw new Error(`Source manifests or lockfiles changed: ${changed.join(', ')}`)
      mkdirSync(dirname(evidencePath!), { recursive: true })
      writeFileSync(evidencePath!, `${JSON.stringify({ targets }, null, 2)}\n`, { flag: 'wx' })
    }
    return passed
  } finally {
    process.off('exit', cleanUp)
    cleanUp()
  }
})
