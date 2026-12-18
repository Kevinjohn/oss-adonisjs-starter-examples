import { test } from '@japa/runner'
import { createHash } from 'node:crypto'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import {
  readPreparedArchives,
  verifyInstalledArchives,
  type PreparedArchive,
} from '../../src/archive_candidates.ts'
import { temporaryDirectory, writeFiles } from '../helpers/app_fixture.ts'
import { fakeRunner } from '../helpers/fake_runner.ts'

const commit = 'a'.repeat(40)

function archiveFixture(directory: string, name: string, repository: string, version: string) {
  const path = join(directory, `${repository}.tgz`)
  const bytes = Buffer.from(`archive:${name}@${version}`)
  writeFileSync(path, bytes)
  return {
    name,
    repository,
    version,
    commit,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    path,
  }
}

test.group('Prepared release archives', () => {
  test('validates the complete archive manifest, package identity and digest', async ({
    assert,
  }) => {
    const directory = temporaryDirectory()
    try {
      const archive = archiveFixture(
        directory,
        '@kevinjohn/adonisjs-first',
        'oss-adonisjs-first',
        '1.2.3'
      )
      const manifest = join(directory, 'archives.json')
      writeFileSync(manifest, JSON.stringify({ archives: [archive] }))
      const runner = fakeRunner({
        'tar -xOf': { status: 0, stdout: '' },
      })
      runner.runner.read = async (command, args, options) => {
        runner.calls.push({ command, args, ...options })
        return {
          status: 0,
          stdout: JSON.stringify({
            name: archive.name,
            version: archive.version,
            repository: {
              url: `git+https://github.com/Kevinjohn/${archive.repository}.git`,
            },
          }),
        }
      }
      const result = await readPreparedArchives({
        path: manifest,
        repositories: new Map([[archive.name, archive.repository]]),
        runner: runner.runner,
      })
      assert.deepEqual(result.candidates, new Map([[archive.name, archive.path]]))
      assert.equal(result.archives[0].sha256, archive.sha256)

      await assert.rejects(
        () =>
          readPreparedArchives({
            path: manifest,
            repositories: new Map([[archive.name, 'oss-adonisjs-substitute']]),
            runner: runner.runner,
          }),
        /Unexpected repository/
      )
      writeFileSync(
        manifest,
        JSON.stringify({ archives: [{ ...archive, sha256: '0'.repeat(64) }] })
      )
      await assert.rejects(
        () =>
          readPreparedArchives({
            path: manifest,
            repositories: new Map([[archive.name, archive.repository]]),
            runner: runner.runner,
          }),
        /SHA-256 mismatch/
      )
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })

  test('records direct and transitive archives only when the installed tree and lock agree', async ({
    assert,
  }) => {
    const directory = temporaryDirectory()
    try {
      const direct = archiveFixture(directory, '@kevinjohn/adonisjs-direct', 'direct', '1.0.0')
      const transitive = archiveFixture(
        directory,
        '@kevinjohn/adonisjs-transitive',
        'transitive',
        '2.0.0'
      )
      const directPath = join(directory, 'node_modules/direct')
      const transitivePath = join(directory, 'node_modules/transitive')
      writeFiles(directPath, {
        'package.json': JSON.stringify({ name: direct.name, version: direct.version }),
        'index.js': 'direct source',
      })
      writeFiles(transitivePath, {
        'package.json': JSON.stringify({ name: transitive.name, version: transitive.version }),
        'index.js': 'transitive source',
      })
      const fileRef = (archive: PreparedArchive) => `file:${relative(directory, archive.path)}`
      const tree = [
        {
          name: 'consumer',
          version: '1.0.0',
          dependencies: {
            [direct.name]: {
              version: direct.version,
              path: directPath,
              resolved: fileRef(direct),
              dependencies: {
                [transitive.name]: {
                  version: transitive.version,
                  path: transitivePath,
                  resolved: fileRef(transitive),
                },
              },
            },
          },
        },
      ]
      writeFiles(directory, {
        'pnpm-lock.yaml': `packages:\n  '${direct.name}@${fileRef(direct)}':\n    resolution: {integrity: sha512-${createHash('sha512').update(readFileSync(direct.path)).digest('base64')}, tarball: ${fileRef(direct)}}\n  '${transitive.name}@${fileRef(transitive)}':\n    resolution: {integrity: sha512-${createHash('sha512').update(readFileSync(transitive.path)).digest('base64')}, tarball: ${fileRef(transitive)}}\nsnapshots:\n`,
      })
      const fake = fakeRunner()
      fake.runner.read = async (command, args, options) => {
        fake.calls.push({ command, args, ...options })
        if (command === 'pnpm') return { status: 0, stdout: JSON.stringify(tree) }
        if (args[0] === '-tzf')
          return { status: 0, stdout: 'package/\npackage/package.json\npackage/index.js\n' }
        if (args[0] === '-tvzf')
          return {
            status: 0,
            stdout: '-rw-r--r-- package/package.json\n-rw-r--r-- package/index.js\n',
          }
        return { status: 1, stdout: '' }
      }
      fake.runner.run = async (command, args, options) => {
        fake.calls.push({ command, args, ...options })
        const archive = args[1] === direct.path ? direct : transitive
        const contents =
          archive === direct
            ? {
                'package.json': JSON.stringify({ name: direct.name, version: direct.version }),
                'index.js': 'direct source',
              }
            : {
                'package.json': JSON.stringify({
                  name: transitive.name,
                  version: transitive.version,
                }),
                'index.js': 'transitive source',
              }
        writeFiles(join(args[args.indexOf('-C') + 1], 'package'), contents)
      }
      assert.deepEqual(
        await verifyInstalledArchives(directory, [direct, transitive], fake.runner),
        {
          [direct.name]: direct.sha256,
          [transitive.name]: transitive.sha256,
        }
      )

      writeFiles(directory, {
        'pnpm-lock.yaml': `packages:\n  '${direct.name}@${fileRef(direct)}':\n    resolution: {integrity: sha512-${createHash('sha512').update(readFileSync(direct.path)).digest('base64')}, tarball: ${fileRef(direct)}}\nsnapshots:\n`,
      })
      await assert.rejects(
        () => verifyInstalledArchives(directory, [direct, transitive], fake.runner),
        /was not selected/
      )
      assert.equal(fake.calls.find((call) => call.command === 'pnpm')?.cwd, directory)
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })
})
