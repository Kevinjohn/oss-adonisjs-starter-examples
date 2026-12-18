import { createHash } from 'node:crypto'
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { type CommandRunner, createCommandEnvironment } from './command_runner.ts'
import { SandboxError } from './errors.ts'

export interface PreparedArchive {
  name: string
  repository: string
  version: string
  commit: string
  sha256: string
  path: string
}

export interface PreparedArchives {
  archives: PreparedArchive[]
}

/** Read and verify the release set before any disposable consumer is modified. */
export async function readPreparedArchives(options: {
  path: string
  repositories: ReadonlyMap<string, string>
  runner: CommandRunner
}): Promise<{ archives: PreparedArchive[]; candidates: ReadonlyMap<string, string> }> {
  if (!isAbsolute(options.path)) throw new SandboxError('--archives must be an absolute path')
  let parsed: PreparedArchives
  try {
    parsed = JSON.parse(readFileSync(options.path, 'utf8'))
  } catch (error) {
    throw new SandboxError(`Could not read archive manifest ${options.path}: ${String(error)}`)
  }
  if (!parsed || !Array.isArray(parsed.archives)) {
    throw new SandboxError('Archive manifest must contain an archives array')
  }

  const byName = new Map<string, PreparedArchive>()
  for (const entry of parsed.archives) {
    if (
      !entry ||
      typeof entry.name !== 'string' ||
      typeof entry.repository !== 'string' ||
      typeof entry.version !== 'string' ||
      typeof entry.commit !== 'string' ||
      !/^[0-9a-f]{40}$/i.test(entry.commit) ||
      typeof entry.sha256 !== 'string' ||
      !/^[0-9a-f]{64}$/i.test(entry.sha256) ||
      typeof entry.path !== 'string' ||
      !isAbsolute(entry.path)
    ) {
      throw new SandboxError(
        'Each archive needs name, repository, version, commit, sha256 and an absolute path'
      )
    }
    if (byName.has(entry.name)) throw new SandboxError(`Duplicate archive for ${entry.name}`)
    if (options.repositories.get(entry.name) !== entry.repository) {
      throw new SandboxError(`Unexpected repository for ${entry.name}: ${entry.repository}`)
    }
    if (!existsSync(entry.path))
      throw new SandboxError(`Missing archive for ${entry.name}: ${entry.path}`)
    const digest = createHash('sha256').update(readFileSync(entry.path)).digest('hex')
    if (digest !== entry.sha256.toLowerCase()) {
      throw new SandboxError(
        `SHA-256 mismatch for ${entry.name}: expected ${entry.sha256}, got ${digest}`
      )
    }
    const unpacked = await options.runner.read(
      'tar',
      ['-xOf', entry.path, 'package/package.json'],
      { cwd: process.cwd(), env: createCommandEnvironment() }
    )
    if (unpacked.status !== 0)
      throw new SandboxError(`Could not read package metadata from ${entry.path}`)
    let manifest: {
      name?: string
      version?: string
      repository?: string | { url?: string }
    }
    try {
      manifest = JSON.parse(unpacked.stdout)
    } catch {
      throw new SandboxError(`Invalid package metadata in ${entry.path}`)
    }
    const repositoryUrl =
      typeof manifest.repository === 'string' ? manifest.repository : manifest.repository?.url
    const expectedRepositoryUrl = `git+https://github.com/Kevinjohn/${entry.repository}.git`
    if (
      manifest.name !== entry.name ||
      manifest.version !== entry.version ||
      repositoryUrl !== expectedRepositoryUrl
    ) {
      throw new SandboxError(
        `Archive identity mismatch for ${entry.name}: found ${manifest.name}@${manifest.version} from ${repositoryUrl ?? 'an unknown repository'}`
      )
    }
    byName.set(entry.name, entry)
  }

  const missing = [...options.repositories.keys()].filter((name) => !byName.has(name))
  const unexpected = [...byName.keys()].filter((name) => !options.repositories.has(name))
  if (missing.length || unexpected.length) {
    throw new SandboxError(
      `Archive set mismatch; missing: ${missing.join(', ') || 'none'}; unexpected: ${unexpected.join(', ') || 'none'}`
    )
  }
  return {
    archives: [...byName.values()],
    candidates: new Map([...byName].map(([name, archive]) => [name, archive.path])),
  }
}

/** Validate the actually installed package tree against the selected archive set. */
export async function verifyInstalledArchives(
  directory: string,
  archives: readonly PreparedArchive[],
  runner: CommandRunner
): Promise<Record<string, string>> {
  const listed = await runner.read('pnpm', ['list', '--depth', 'Infinity', '--json'], {
    cwd: directory,
    env: createCommandEnvironment(),
  })
  if (listed.status !== 0)
    throw new SandboxError(`Could not inspect installed packages in ${directory}`)
  let tree: unknown
  try {
    tree = JSON.parse(listed.stdout)
  } catch {
    throw new SandboxError(`Invalid pnpm list output in ${directory}`)
  }
  const installed = new Map<string, Map<string, { path: string; resolved: string }[]>>()
  const visit = (value: unknown, dependencyName?: string) => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item)
      return
    }
    if (!value || typeof value !== 'object') return
    const node = value as {
      name?: unknown
      version?: unknown
      path?: unknown
      resolved?: unknown
      dependencies?: Record<string, unknown>
    }
    const name = typeof node.name === 'string' ? node.name : dependencyName
    if (name && typeof node.version === 'string') {
      const packages =
        installed.get(name) ?? new Map<string, { path: string; resolved: string }[]>()
      const instances = packages.get(node.version) ?? []
      instances.push({
        path: typeof node.path === 'string' ? node.path : '',
        resolved: typeof node.resolved === 'string' ? node.resolved : '',
      })
      packages.set(node.version, instances)
      installed.set(name, packages)
    }
    for (const [childName, dependency] of Object.entries(node.dependencies ?? {})) {
      visit(dependency, childName)
    }
  }
  visit(tree)

  const lock = readFileSync(`${directory}/pnpm-lock.yaml`, 'utf8')
  const exercised: Record<string, string> = {}
  for (const archive of archives) {
    const packages = installed.get(archive.name)
    if (!packages) continue
    if (packages.size !== 1 || !packages.has(archive.version)) {
      throw new SandboxError(
        `${archive.name} resolved to ${[...packages.keys()].join(', ')}, expected ${archive.version}`
      )
    }
    const instances = packages.get(archive.version) ?? []
    if (!instances.length || instances.some(({ path }) => !path || !existsSync(path))) {
      throw new SandboxError(`${archive.name}@${archive.version} has no installed package path`)
    }
    for (const instance of instances) {
      if (
        !instance.resolved.startsWith('file:') ||
        resolveFileReference(directory, instance.resolved) !== resolve(archive.path)
      ) {
        throw new SandboxError(
          `${archive.name}@${archive.version} resolved from ${instance.resolved || 'an unknown source'}`
        )
      }
      await verifyArchiveTree(archive, realpathSync(instance.path), runner)
    }
    const integrity = createHash('sha512').update(readFileSync(archive.path)).digest('base64')
    if (!lockHasArchive(lock, directory, archive.name, archive.path, integrity)) {
      throw new SandboxError(`${archive.name} was not selected from ${archive.path}`)
    }
    exercised[archive.name] = archive.sha256.toLowerCase()
  }
  if (!Object.keys(exercised).length)
    throw new SandboxError(`No release archives were installed in ${directory}`)
  return exercised
}

async function verifyArchiveTree(
  archive: PreparedArchive,
  installedPath: string,
  runner: CommandRunner
): Promise<void> {
  const env = createCommandEnvironment()
  const cwd = process.cwd()
  const listing = await runner.read('tar', ['-tzf', archive.path], { cwd, env })
  if (listing.status !== 0) throw new SandboxError(`Could not list files in ${archive.path}`)
  const entries = listing.stdout.split('\n').filter(Boolean)
  if (
    !entries.length ||
    entries.some((entry) => {
      const path = entry.replace(/\/$/, '')
      return (
        (path !== 'package' && !path.startsWith('package/')) ||
        path.split('/').some((part) => part === '..' || part === '.') ||
        path.split('/').includes('node_modules') ||
        path.startsWith('/')
      )
    })
  ) {
    throw new SandboxError(`Unsafe or unexpected archive paths in ${archive.path}`)
  }
  const verbose = await runner.read('tar', ['-tvzf', archive.path], { cwd, env })
  if (
    verbose.status !== 0 ||
    verbose.stdout
      .split('\n')
      .some((line) => line && !line.startsWith('-') && !line.startsWith('d'))
  ) {
    throw new SandboxError(
      `Archive must contain only regular files and directories: ${archive.path}`
    )
  }

  const extraction = mkdtempSync(join(tmpdir(), 'candidate-archive-'))
  try {
    await runner.run('tar', ['-xzf', archive.path, '-C', extraction], { cwd, env })
    const expectedPath = join(extraction, 'package')
    const expected = snapshotFiles(expectedPath)
    const actual = snapshotFiles(installedPath)
    const missing = [...expected.keys()].filter((path) => !actual.has(path))
    const added = [...actual.keys()].filter((path) => !expected.has(path))
    const changed = [...expected]
      .filter(([path, digest]) => actual.has(path) && actual.get(path) !== digest)
      .map(([path]) => path)
    if (missing.length || added.length || changed.length) {
      throw new SandboxError(
        `${archive.name} installed files differ from ${archive.path}; missing ${missing.join(', ') || 'none'}; added ${added.join(', ') || 'none'}; changed ${changed.join(', ') || 'none'}`
      )
    }
  } finally {
    rmSync(extraction, { recursive: true, force: true })
  }
}

function snapshotFiles(directory: string): Map<string, string> {
  const files = new Map<string, string>()
  const visit = (path: string) => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      if (entry.name === 'node_modules') continue
      const absolute = join(path, entry.name)
      if (entry.isDirectory()) visit(absolute)
      else if (entry.isFile()) {
        files.set(
          relative(directory, absolute).split(sep).join('/'),
          createHash('sha256').update(readFileSync(absolute)).digest('hex')
        )
      } else {
        throw new SandboxError(`Unexpected non-file in installed package: ${absolute}`)
      }
    }
  }
  if (!existsSync(directory) || !lstatSync(directory).isDirectory()) {
    throw new SandboxError(`Package directory is missing: ${directory}`)
  }
  visit(directory)
  return files
}

/** Find the lockfile package entry that binds a name and version to its archive integrity. */
function lockHasArchive(
  lock: string,
  directory: string,
  name: string,
  archivePath: string,
  integrity: string
): boolean {
  const lines = lock.split('\n')
  const section = lines.indexOf('packages:')
  if (section < 0) return false
  const nextSection = lines.findIndex(
    (line, index) => index > section && /^[a-z][\w-]*:$/.test(line)
  )
  const end = nextSection < 0 ? lines.length : nextSection
  for (let index = section + 1; index < end; index++) {
    const line = lines[index]
    const match = /^ {2}(?:'((?:[^']|'')+)'|"([^"]+)"|([^:]+)):$/.exec(line)
    if (!match) continue
    const packageKey = (match[1] ?? match[2] ?? match[3]).replaceAll("''", "'")
    if (!packageKey.startsWith(`${name}@`)) continue
    let blockEnd = end
    for (let cursor = index + 1; cursor < end; cursor++) {
      if (/^ {2}[^\s]/.test(lines[cursor])) {
        blockEnd = cursor
        break
      }
    }
    const block = lines.slice(index, blockEnd).join('\n')
    const tarballMatch = /tarball:\s*(?:"([^"]+)"|'([^']+)'|([^}\n]+))/.exec(block)
    const tarball = (tarballMatch?.[1] ?? tarballMatch?.[2] ?? tarballMatch?.[3])
      ?.trim()
      .replace(/,$/, '')
    if (
      block.includes(`integrity: sha512-${integrity}`) &&
      tarball?.startsWith('file:') &&
      resolveFileReference(directory, tarball) === resolve(archivePath)
    ) {
      return true
    }
  }
  return false
}

function resolveFileReference(directory: string, reference: string): string {
  return resolve(directory, reference.slice('file:'.length))
}
