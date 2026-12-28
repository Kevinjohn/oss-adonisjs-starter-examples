import { randomUUID } from 'node:crypto'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  type BackgroundProcess,
  type CommandRunner,
  createCommandEnvironment,
} from './command_runner.ts'
import { SandboxError } from './errors.ts'
import { readBrowserDiagnostics, readTestCounts } from './e2e_metrics.ts'
import { requireOwnWorkspace } from './own_workspace.ts'
import { SUPPORTED_KITS } from './kits.ts'
import { applyReleaseCandidates, type ReleaseCandidates } from './release_candidates.ts'
import { type PreparedArchive, verifyInstalledArchives } from './archive_candidates.ts'

/** Database settings for a disposable copy. The single-app CLI supplies these for PostgreSQL. */
export interface AppTestDatabase {
  DB_CONNECTION?: string
  DB_HOST?: string
  DB_PORT?: string
  DB_USER?: string
  DB_PASSWORD?: string
  DB_DATABASE?: string
  DB_TEST_DATABASE?: string
}

export interface AppTestOptions {
  root: string
  kit: string
  installBrowsers: boolean
  runner: CommandRunner
  signal?: AbortSignal
  database?: AppTestDatabase
  /** Resolves when the owned endpoint answers, rejects after the timeout. */
  waitForUrl: typeof waitForUrl
  port?: number
  vitePort?: number
  productionAssets?: boolean
  candidates?: ReleaseCandidates
  candidateArchives?: readonly PreparedArchive[]
  onTestOutput?: (chunk: string) => void
  onBrowserDiagnostics?: (report: ReturnType<typeof readBrowserDiagnostics>) => void
  /** Path of the Playwright CLI that the app's `@japa/browser-client` uses. */
  playwrightCli?: (appDirectory: string) => string
  log: (line: string) => void
}

const VITE_SCRIPT = fileURLToPath(new URL('./vite_server.mjs', import.meta.url))

function resolvePlaywrightCliPath(appDirectory: string): string {
  const browserClient = createRequire(join(appDirectory, 'package.json')).resolve(
    '@japa/browser-client'
  )
  const playwright = createRequire(browserClient).resolve('playwright/package.json')
  return join(dirname(playwright), 'cli.js')
}

export async function waitForUrl(
  url: string,
  timeoutMs: number,
  options: { signal?: AbortSignal; expectedReadiness?: string } = {}
): Promise<void> {
  const deadline = performance.now() + timeoutMs
  while (performance.now() < deadline) {
    options.signal?.throwIfAborted()
    const remaining = Math.ceil(deadline - performance.now())
    const timeout = AbortSignal.timeout(Math.max(0, remaining))
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
    try {
      const response = await fetch(url, { signal, redirect: 'error' })
      await response.body?.cancel()
      if (
        response.ok &&
        (options.expectedReadiness === undefined ||
          response.headers.get('x-starter-runner-readiness') === options.expectedReadiness)
      ) {
        return
      }
    } catch {
      options.signal?.throwIfAborted()
    }
    const pause = Math.min(100, deadline - performance.now())
    if (pause > 0) await delay(pause, undefined, { signal: options.signal })
  }
  throw new SandboxError(`${url} did not answer within ${timeoutMs / 1000}s`)
}

/**
 * Installs, checks and tests one app in a private copy under `tmp/test-app/`.
 */
export async function testApp(
  options: AppTestOptions
): Promise<Record<string, string> | undefined> {
  options.signal?.throwIfAborted()
  if (!(SUPPORTED_KITS as readonly string[]).includes(options.kit)) {
    throw new SandboxError(`Unknown kit ${options.kit}`)
  }
  const source = resolve(options.root, 'apps', options.kit)
  if (!existsSync(join(source, 'package.json'))) throw new SandboxError(`No app at ${source}`)
  const database: AppTestDatabase =
    options.database?.DB_CONNECTION === 'postgres'
      ? options.database
      : { DB_CONNECTION: options.database?.DB_CONNECTION ?? 'sqlite' }
  if (
    database.DB_CONNECTION === 'postgres' &&
    (!database.DB_DATABASE?.trim() ||
      !database.DB_TEST_DATABASE?.trim() ||
      database.DB_DATABASE === database.DB_TEST_DATABASE)
  ) {
    throw new SandboxError(
      'PostgreSQL app checks require distinct DB_DATABASE and DB_TEST_DATABASE'
    )
  }
  const copies = join(options.root, 'tmp', 'test-app')
  mkdirSync(copies, { recursive: true })
  const app = mkdtempSync(join(copies, `${options.kit}-`))

  const env = createCommandEnvironment({
    // Lets an old locked Playwright run on a host it does not recognise; CI never sets it.
    PLAYWRIGHT_HOST_PLATFORM_OVERRIDE: process.env.PLAYWRIGHT_HOST_PLATFORM_OVERRIDE,
    PORT: options.port?.toString(),
    APP_URL: options.port === undefined ? undefined : `http://127.0.0.1:${options.port}`,
  })
  const run = (
    command: string,
    args: string[],
    settings: {
      env?: NodeJS.ProcessEnv
      onOutput?: (chunk: string) => void
      interactive?: boolean
    } = {}
  ) => {
    options.signal?.throwIfAborted()
    options.log(`$ ${[command, ...args].join(' ')}`)
    return options.runner.run(command, args, { cwd: app, env, ...settings })
  }
  const diagnosticsFile = join(app, 'browser-diagnostics.ndjson')
  let vite: BackgroundProcess | undefined
  let interruptionCleanup: Promise<void> | undefined
  const onAbort = () => {
    interruptionCleanup = options.runner.stopRunning()
    // Cleanup below awaits this result after the interrupted command settles.
    void interruptionCleanup.catch(() => {})
  }
  options.signal?.addEventListener('abort', onAbort, { once: true })
  const failures: unknown[] = []
  let exercised: Record<string, string> | undefined
  try {
    cpSync(source, app, {
      recursive: true,
      verbatimSymlinks: true,
      filter: (path) => {
        const name = relative(source, path)
        if (name.split(sep).includes('node_modules')) return false
        // Keep the checked-in profiles. A developer's private connection settings stay outside the copy.
        return !/^\.env(?:\.|$)/.test(name) || name === '.env.example' || name === '.env.test'
      },
    })
    requireOwnWorkspace(app, options.kit)
    if (options.candidates) applyReleaseCandidates(app, options.candidates)
    await run('pnpm', [
      'install',
      options.candidates ? '--no-frozen-lockfile' : '--frozen-lockfile',
    ])
    if (options.candidateArchives) {
      exercised = await verifyInstalledArchives(app, options.candidateArchives, options.runner)
    }
    copyFileSync(join(app, '.env.example'), join(app, '.env'))
    await run('pnpm', ['exec', 'node', 'ace', 'generate:key', '--force'])
    await run('pnpm', ['exec', 'node', 'ace', 'codegen'])
    // PostgreSQL prep must boot with the same database safety checks as the suite.
    await run('pnpm', ['exec', 'node', 'ace', 'migration:run', '--force'], {
      env: {
        ...env,
        ...database,
        NODE_ENV: database.DB_CONNECTION === 'postgres' ? 'test' : undefined,
      },
    })

    const manifest = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8'))
    const browser = Boolean(manifest.devDependencies?.['@japa/browser-client'])
    for (const script of ['format:check', 'lint', 'typecheck', 'build']) {
      if (manifest.scripts?.[script]) await run('pnpm', [script])
    }

    if (browser && options.installBrowsers) {
      const cli = (options.playwrightCli ?? resolvePlaywrightCliPath)(app)
      await run('node', [cli, 'install', '--with-deps', 'chromium'], { interactive: true })
    }
    if (browser && options.onBrowserDiagnostics) {
      env.E2E_BROWSER_DIAGNOSTICS = pathToFileURL(
        join(options.root, 'src/browser_diagnostics.mjs')
      ).href
      env.E2E_BROWSER_METRICS_FILE = diagnosticsFile
    }
    if (browser && options.productionAssets) {
      const assets = 'public/assets'
      const built = join(app, 'build', assets)
      if (!existsSync(join(built, '.vite/manifest.json'))) {
        throw new SandboxError(`The ${options.kit} build did not produce a Vite manifest`)
      }
      rmSync(join(app, assets), { recursive: true, force: true })
      cpSync(built, join(app, assets), { recursive: true })
      env.E2E_PRODUCTION_ASSETS = '1'
    } else if (browser) {
      const port = options.vitePort ?? 5173
      // A response from another listener on this port cannot satisfy this run's probe.
      const readinessPath = `/@starter-runner/${randomUUID()}`
      const controller = new AbortController()
      const signal = options.signal
        ? AbortSignal.any([options.signal, controller.signal])
        : controller.signal
      signal.throwIfAborted()
      options.log(`$ vite --host 127.0.0.1 --port ${port} --strictPort`)
      vite = options.runner.start(process.execPath, [VITE_SCRIPT, String(port), readinessPath], {
        cwd: app,
        env,
      })
      try {
        await Promise.race([
          vite.exited.then((error) => {
            throw error
          }),
          options.waitForUrl(`http://127.0.0.1:${port}${readinessPath}`, 30_000, {
            signal,
            expectedReadiness: readinessPath,
          }),
        ])
      } finally {
        controller.abort()
      }
    }

    const runSuite = async (args: string[], profile: NodeJS.ProcessEnv = {}) => {
      let output = ''
      const observe = options.onTestOutput
      await run('pnpm', args, {
        env: { ...env, ...database, ...profile },
        onOutput:
          observe &&
          ((chunk) => {
            output += chunk
            observe(chunk)
          }),
      })
      if (observe) {
        const counts = readTestCounts(output)
        if (!counts?.passed || counts.cases !== counts.passed || counts.failed || counts.skipped) {
          throw new SandboxError(`Incomplete test results for pnpm ${args.join(' ')}`)
        }
      }
    }
    await runSuite(['test'])
    if (options.kit === 'api') {
      await runSuite(['test:session'], {
        ACCOUNT_KIT_AUTH_STRATEGY: 'session',
        SESSION_DRIVER: 'database',
      })
      await runSuite(['test', '--files=tests/functional/admission.spec.ts'], {
        ACCOUNT_KIT_ADMISSION_DOMAINS: 'example.test',
      })
    }
  } catch (error) {
    failures.push(error)
  } finally {
    options.signal?.removeEventListener('abort', onAbort)
  }
  try {
    await interruptionCleanup
  } catch (error) {
    failures.push(error)
  }
  try {
    options.onBrowserDiagnostics?.(readBrowserDiagnostics(diagnosticsFile))
  } catch (error) {
    failures.push(error)
  }
  try {
    await vite?.stop()
  } catch (error) {
    failures.push(error)
  }
  try {
    rmSync(app, { recursive: true, force: true })
  } catch (error) {
    failures.push(error)
  }
  if (options.signal?.aborted && !failures.includes(options.signal.reason)) {
    failures.push(options.signal.reason)
  }
  if (failures.length > 1) throw new AggregateError(failures, 'App check and cleanup failed')
  if (failures.length === 1) throw failures[0]
  return exercised
}
