import { once } from 'node:events'
import {
  createReadStream,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { type CommandRunner, createCommandEnvironment } from './command_runner.ts'
import { collectTestResults } from './e2e_metrics.ts'
import { SandboxError } from './errors.ts'
import { applyReleaseCandidates, type ReleaseCandidates } from './release_candidates.ts'
import { type PreparedArchive, verifyInstalledArchives } from './archive_candidates.ts'

/** The one maintained starter template, relative to the repository root. */
export const STARTER = 'starters/inertia-react'

const SETUP_CHOICES = new URL('./starter_setup_choices.json', import.meta.url)
const TOOLING_MANIFEST = new URL('../package.json', import.meta.url)

// Account Kit 0.17.3's preview cannot inspect the starter's UserSchema composition with
// Lucid Soft Delete. The doctors and the scaffolded app's build and tests verify the live wiring.
const knownSetupUserDiagnostics = new Map([
  [
    'user.idType',
    'Model must expose one physical id primary column with the selected TypeScript id type',
  ],
  [
    'user.model',
    'Resolve the imported Lucid BaseModel inheritance before using this model for generated migrations',
  ],
])

/**
 * Configures one starter smoke test: the repository, the template source, the runner and the log.
 */
export interface StarterTestOptions {
  root: string
  /**
   * The `create-adonisjs --kit` source, such as
   * `github:Kevinjohn/oss-adonisjs-starter-examples/starters/inertia-react#<ref>`. When omitted,
   * the committed starter in `root` is served to `create-adonisjs` over local HTTP. The supplied
   * source must match the committed starter in `root`, including `database/schema.ts`, because
   * generated-file drift is checked against that checkout.
   */
  source?: string
  runner: CommandRunner
  /** Path of the `create-adonisjs` command-line script. */
  createAdonisjs?: string
  candidates?: ReleaseCandidates
  candidateArchives?: readonly PreparedArchive[]
  onTestOutput?: (chunk: string) => void
  log: (line: string) => void
}

/** Where one smoke-test command runs; each field defaults to the scaffolded app's. */
interface StarterCommandOptions {
  cwd?: string
  env?: NodeJS.ProcessEnv
  onOutput?: (chunk: string) => void
}

function resolveCreateAdonisjs(root: string): string {
  const main = createRequire(join(root, 'package.json')).resolve('create-adonisjs')
  return join(dirname(main), 'bin', 'run.js')
}

/** Every file under `folder`, by relative path, with its contents. */
function snapshot(folder: string): Map<string, string> {
  if (!existsSync(folder)) return new Map()
  const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) =>
    entry.isFile()
  )
  return new Map(
    files.map((entry) => {
      const path = join(entry.parentPath, entry.name)
      return [path.slice(folder.length + 1), readFileSync(path, 'utf8')]
    })
  )
}

/** Serve one file at a fixed path on a loopback port until `close` is called. */
async function serveFile(path: string, name: string) {
  const server = createServer((request, response) => {
    if (request.url !== `/${name}`) {
      response.writeHead(404).end()
      return
    }
    response.writeHead(200, { 'content-type': 'application/gzip' })
    if (request.method === 'HEAD') response.end()
    else createReadStream(path).pipe(response)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  // `listening` on the explicitly configured TCP server guarantees a TCP address is available.
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/${name}`,
    close() {
      server.close()
      server.closeAllConnections()
    },
  }
}

/**
 * Scaffolds the starter with `create-adonisjs` into a temporary folder, as a user would, then
 * runs its migrations, package checks, type check, lint, build and tests there.
 */
export async function testStarter(
  options: StarterTestOptions
): Promise<Record<string, string> | undefined> {
  const work = mkdtempSync(join(tmpdir(), 'starter-test-'))
  const app = join(work, 'my-app')
  // GIGET_AUTH lets create-adonisjs download from GitHub with a token, as CI does. Only that
  // command gets it, so the checks run in the new app afterwards never see the token.
  const env = createCommandEnvironment()
  // The new app runs on its own .env defaults, as it will for its users.
  delete env.HOST
  delete env.LIMITER_STORE
  let signalExitCode: number | undefined
  let exercised: Record<string, string> | undefined
  let interruptionCleanup: Promise<void> | undefined
  const assertRunning = () => {
    if (signalExitCode !== undefined) throw new SandboxError('Starter smoke test was interrupted.')
  }
  const run = (command: string, args: string[], where: StarterCommandOptions = {}) => {
    assertRunning()
    options.log(`$ ${[command, ...args].join(' ')}`)
    return options.runner.run(command, args, {
      cwd: where.cwd ?? app,
      env: where.env ?? env,
      onOutput: where.onOutput,
    })
  }
  const read = (command: string, args: string[], where: StarterCommandOptions = {}) => {
    assertRunning()
    options.log(`$ ${[command, ...args].join(' ')}`)
    return options.runner.read(command, args, { cwd: where.cwd ?? app, env: where.env ?? env })
  }
  let server: { url: string; close(): void } | undefined
  const cleanUp = () => {
    server?.close()
    rmSync(work, { recursive: true, force: true })
  }
  // An interrupted run stops the command in progress, then removes the scaffolded app and its
  // installed packages.
  const onSignal = (signal: NodeJS.Signals) => {
    if (signalExitCode !== undefined) return
    signalExitCode = signal === 'SIGINT' ? 130 : 143
    interruptionCleanup = options.runner.stopRunning()
    // The main cleanup awaits this promise and reports a stop failure.
    void interruptionCleanup.catch(() => {})
  }
  process.once('SIGINT', onSignal)
  process.once('SIGTERM', onSignal)
  try {
    // Corepack needs a project pin even before create-adonisjs has downloaded the starter.
    // The child installer sees the pin in the ancestor directory for the unpinned template.
    const { packageManager } = JSON.parse(readFileSync(TOOLING_MANIFEST, 'utf8'))
    writeFileSync(join(work, 'package.json'), JSON.stringify({ packageManager }))

    if (options.source && options.candidates) {
      throw new SandboxError(
        'The release-candidate smoke test requires the local committed starter'
      )
    }
    let source = options.source
    if (!source) {
      const status = await read(
        'git',
        ['status', '--porcelain', '--untracked-files=all', '--', STARTER],
        { cwd: options.root, env }
      )
      if (status.status !== 0) throw new SandboxError(`git status failed in ${options.root}`)
      if (status.stdout.trim()) {
        throw new SandboxError(
          `${STARTER} has uncommitted changes. The smoke test scaffolds the committed starter, so commit them first.`
        )
      }
      const archive = join(work, 'inertia-react.tar.gz')
      await run(
        'git',
        ['archive', '--format=tar.gz', '--prefix=inertia-react/', '-o', archive, `HEAD:${STARTER}`],
        { cwd: options.root }
      )
      if (options.candidates) {
        await run('tar', ['-xzf', archive, '-C', work], { cwd: work })
        applyReleaseCandidates(join(work, 'inertia-react'), options.candidates)
        // BSD tar can emit AppleDouble metadata files, which the generator reads as source.
        await run('tar', ['-czf', archive, '-C', work, 'inertia-react'], {
          cwd: work,
          env: { ...env, COPYFILE_DISABLE: '1' },
        })
      }
      server = await serveFile(archive, 'inertia-react.tar.gz')
      source = server.url
    }

    const createAdonisjs = options.createAdonisjs ?? resolveCreateAdonisjs(options.root)
    await run(
      process.execPath,
      [createAdonisjs, app, `--kit=${source}`, '--pkg=pnpm', '--verbose'],
      {
        cwd: work,
        env: {
          ...env,
          ...(options.candidates ? { pnpm_config_frozen_lockfile: 'false' } : {}),
          ...(process.env.GIGET_AUTH ? { GIGET_AUTH: process.env.GIGET_AUTH } : {}),
        },
      }
    )
    if (options.candidateArchives) {
      exercised = await verifyInstalledArchives(app, options.candidateArchives, options.runner)
    }

    // create-adonisjs removes the README; the app's own instructions must survive it.
    await run('ls', ['docs/getting-started.md'])

    // The template ships its generated `.adonisjs` files, as AdonisJS starter kits do, because
    // routes import them before any command can generate them.
    const generated = join(app, '.adonisjs')
    const committed = snapshot(generated)
    await run('node', ['ace', 'codegen'])
    const regenerated = snapshot(generated)
    const stale = [...new Set([...committed.keys(), ...regenerated.keys()])]
      .filter((path) => committed.get(path) !== regenerated.get(path))
      .sort()
    if (stale.length > 0) {
      for (const path of stale) {
        const before = committed.get(path)?.split('\n') ?? []
        const after = regenerated.get(path)?.split('\n') ?? []
        const first = before.findIndex((line, index) => after[index] !== line)
        const line = first < 0 ? before.length : first
        options.log(`${path}:${line + 1}\n- ${before[line] ?? ''}\n+ ${after[line] ?? ''}`)
      }
      throw new SandboxError(
        `${STARTER}/.adonisjs is out of date (${stale.join(', ')}). Run node ace codegen in ${STARTER} and commit the result.`
      )
    }

    await run('node', ['ace', 'migration:run'])
    const committedSchema = join(options.root, STARTER, 'database/schema.ts')
    const scaffoldSchema = join(app, 'database/schema.ts')
    if (
      existsSync(committedSchema) &&
      (!existsSync(scaffoldSchema) ||
        readFileSync(scaffoldSchema, 'utf8') !== readFileSync(committedSchema, 'utf8'))
    ) {
      throw new SandboxError(
        `${STARTER}/database/schema.ts is out of date. Run node ace migration:run in ${STARTER} and commit database/schema.ts.`
      )
    }
    await run('node', ['ace', 'account-kit:doctor'])
    await run('node', ['ace', 'access-control:doctor'])
    await run('pnpm', ['verify:routes'])

    // The starter owns its Account Kit integration, so guided setup would report its config and
    // migrations as conflicts. Its preview must still inspect the guard and report any unexpected
    // user-model diagnostics.
    const choices = join(work, 'account_kit_setup_choices.json')
    writeFileSync(choices, readFileSync(SETUP_CHOICES))
    const setupArgs = ['ace', 'account-kit:setup', `--input=${choices}`]
    const preview = await read('node', setupArgs, { cwd: app, env })
    // The pillars echo the choices file; only the diagnostics show what setup read from config.
    let pillars: Record<string, string> | undefined
    let diagnostics: unknown
    try {
      ;({ pillars, diagnostics } = JSON.parse(preview.stdout))
    } catch {
      // Output that is not JSON leaves both unset, so the check below throws with the full output.
    }
    if (
      preview.status === null ||
      pillars?.authentication !== 'session guard web' ||
      pillars?.user !== '#models/user / users / integer' ||
      !Array.isArray(diagnostics) ||
      diagnostics.some(
        (entry) =>
          entry?.field === 'authentication.guard' ||
          (entry?.severity === 'error' &&
            typeof entry?.field === 'string' &&
            entry.field.startsWith('user') &&
            (!knownSetupUserDiagnostics.has(entry.field) ||
              knownSetupUserDiagnostics.get(entry.field) !== entry.message))
      )
    ) {
      throw new SandboxError(
        `account-kit:setup did not read the starter's session guard and user model:\n${preview.stdout}`
      )
    }
    options.log(`account-kit:setup checked ${pillars.authentication} for ${pillars.user}`)

    for (const script of ['typecheck', 'lint', 'build']) await run('pnpm', [script])
    const results = collectTestResults(options.onTestOutput)
    await run('pnpm', ['test'], { onOutput: results.onOutput })
    results.assertComplete('pnpm test')
  } finally {
    process.off('SIGINT', onSignal)
    process.off('SIGTERM', onSignal)
    try {
      if (interruptionCleanup) await interruptionCleanup
    } finally {
      cleanUp()
    }
    if (signalExitCode !== undefined) process.exit(signalExitCode)
  }
  return exercised
}
