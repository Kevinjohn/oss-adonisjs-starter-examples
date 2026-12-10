import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { type CommandRunner, createCommandEnvironment } from './command_runner.ts'
import { SandboxError } from './errors.ts'
import { SUPPORTED_KITS } from './kits.ts'
import { requireOwnWorkspace } from './own_workspace.ts'

export type ReleaseCandidates = ReadonlyMap<string, string>

function manifestAt(directory: string) {
  return JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'))
}

/** Discover candidate repositories from the release URLs already used by the consumers. */
export function candidateRepositories(root: string, starter: string) {
  const repos = new Map<string, string>()
  for (const consumer of [...SUPPORTED_KITS.map((kit) => join('apps', kit)), starter]) {
    const { dependencies } = manifestAt(join(root, consumer))
    for (const [name, spec] of Object.entries<string>(dependencies ?? {})) {
      if (!name.startsWith('@kevinjohn/adonisjs-')) continue
      const repository = /^https:\/\/github\.com\/[^/]+\/(oss-adonisjs-[\w-]+)\/releases\//.exec(
        spec
      )?.[1]
      if (!repository || (repos.has(name) && repos.get(name) !== repository)) {
        throw new SandboxError(`Cannot identify a single release repository for ${name}: ${spec}`)
      }
      repos.set(name, repository)
    }
  }
  if (!repos.size) throw new SandboxError('No release packages found in the consumers')
  return repos
}

/** Pack existing build output once for the complete matrix, without running package lifecycle scripts. */
export async function packReleaseCandidates(options: {
  repositories: ReadonlyMap<string, string>
  packagesDir: string
  output: string
  runner: CommandRunner
  log: (line: string) => void
}): Promise<ReleaseCandidates> {
  const candidates = new Map<string, string>()
  for (const [name, repo] of options.repositories) {
    const cwd = resolve(options.packagesDir, repo)
    if (!existsSync(join(cwd, 'package.json'))) {
      throw new SandboxError(`Missing local checkout for ${name}: ${cwd}`)
    }
    const manifest = manifestAt(cwd)
    if (manifest.name !== name || typeof manifest.main !== 'string') {
      throw new SandboxError(`${cwd} must contain the ${name} package with a built entry point`)
    }
    const archive = join(options.output, `${repo}.tgz`)
    const args = ['pack', '--config.ignore-scripts=true', '--json', '--out', archive]
    const result = await options.runner.read('pnpm', args, { cwd, env: createCommandEnvironment() })
    if (result.status !== 0)
      throw new SandboxError(`Could not pack ${name} at ${cwd}\n${result.stdout}`)
    const packed = JSON.parse(result.stdout)
    if (
      packed.name !== name ||
      !packed.files?.some(
        (file: { path: string }) => file.path === manifest.main.replace(/^\.\//, '')
      ) ||
      !existsSync(archive)
    ) {
      throw new SandboxError(
        `${name} is missing ${manifest.main} in its tarball. Run pnpm build in ${cwd} first.`
      )
    }
    options.log(`Packed ${name}@${packed.version} from ${cwd}`)
    candidates.set(name, archive)
  }
  return candidates
}

/** Select local tarballs in a disposable consumer, including for references from other packages. */
export function applyReleaseCandidates(directory: string, candidates: ReleaseCandidates) {
  requireOwnWorkspace(directory, 'Release-candidate consumer')
  const manifest = manifestAt(directory)
  for (const name of Object.keys(manifest.dependencies ?? {})) {
    const archive = candidates.get(name)
    if (archive) {
      manifest.dependencies[name] = `file:${archive}`
    } else if (name.startsWith('@kevinjohn/adonisjs-')) {
      throw new SandboxError(`No release candidate for ${name}`)
    }
  }
  writeFileSync(join(directory, 'package.json'), JSON.stringify(manifest, null, 2) + '\n')

  const workspaceFile = join(directory, 'pnpm-workspace.yaml')
  const workspace = readFileSync(workspaceFile, 'utf8')
  const quote = (value: string) => (/['\r\n\t]/.test(value) ? JSON.stringify(value) : `'${value}'`)
  const overrides = Array.from(
    candidates,
    ([name, archive]) => `  ${quote(name)}: ${quote(`file:${archive}`)}`
  ).join('\n')
  // The examples use a block map for existing overrides. Preserve unrelated settings and comments.
  if (/^overrides:/m.test(workspace) && !/^overrides:[ \t]*$/m.test(workspace)) {
    throw new SandboxError(`Expected a block map for overrides in ${workspaceFile}`)
  }
  const merged = /^overrides:[ \t]*$/m.test(workspace)
    ? workspace.replace(/^overrides:[ \t]*$/m, () => `overrides:\n${overrides}`)
    : `${workspace.trimEnd()}\noverrides:\n${overrides}\n`
  writeFileSync(workspaceFile, merged)
}
