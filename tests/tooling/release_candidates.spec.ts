import { test } from '@japa/runner'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  applyReleaseCandidates,
  candidateRepositories,
  packReleaseCandidates,
} from '../../src/release_candidates.ts'
import { SUPPORTED_KITS } from '../../src/kits.ts'
import { STARTER } from '../../src/starter_test.ts'
import { appFiles, temporaryDirectory, writeFiles } from '../helpers/app_fixture.ts'
import { fakeRunner } from '../helpers/fake_runner.ts'

const name = '@kevinjohn/adonisjs-request-deduplication'
const repository = 'oss-adonisjs-duplicate-request-guard'
const spec = `https://github.com/Kevinjohn/${repository}/releases/download/v1.0/local.tgz`

test.group('Release candidates', () => {
  test('packs the repository named by the release URL and checks its built entry point', async ({
    assert,
  }) => {
    const root = temporaryDirectory()
    try {
      for (const consumer of [...SUPPORTED_KITS.map((kit) => join('apps', kit)), STARTER]) {
        writeFiles(join(root, consumer), {
          'package.json': JSON.stringify({ dependencies: { [name]: spec } }),
        })
      }
      const repositories = candidateRepositories(root, STARTER)
      assert.deepEqual([...repositories], [[name, repository]])
      writeFiles(join(root, repository), {
        'package.json': JSON.stringify({ name, main: './build/index.js' }),
      })
      const output = join(root, `${repository}.tgz`)
      const fake = fakeRunner()
      const pack = (files: { path: string }[]) =>
        packReleaseCandidates({
          repositories,
          packagesDir: root,
          output: root,
          runner: {
            ...fake.runner,
            async read(command, args, options) {
              await fake.runner.read(command, args, options)
              writeFileSync(output, 'tarball fixture')
              return { status: 0, stdout: JSON.stringify({ name, version: '1.1.0', files }) }
            },
          },
          log: () => {},
        })
      await assert.rejects(() => pack([{ path: 'package.json' }]), /Run pnpm build/)
      assert.deepEqual([...(await pack([{ path: 'build/index.js' }]))], [[name, output]])
      assert.equal(fake.calls[0].cwd, join(root, repository))
      assert.include(fake.calls[0].args, '--config.ignore-scripts=true')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('sets package and override locations while preserving the existing lock and overrides', ({
    assert,
  }) => {
    const root = temporaryDirectory()
    try {
      writeFiles(root, {
        ...appFiles('api'),
        'package.json': JSON.stringify({ dependencies: { [name]: spec, luxon: '^3' } }),
        'pnpm-workspace.yaml': 'overrides:\n  existing: ^1\nallowBuilds: {}\n',
      })
      const archive = join(root, 'candidate packages', 'candidate.tgz')
      applyReleaseCandidates(root, new Map([[name, archive]]))
      const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
      assert.deepEqual(manifest.dependencies, { [name]: `file:${archive}`, luxon: '^3' })
      assert.equal(
        readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8'),
        `overrides:\n  '${name}': 'file:${archive}'\n  existing: ^1\nallowBuilds: {}\n`
      )
      assert.equal(
        readFileSync(join(root, 'pnpm-lock.yaml'), 'utf8'),
        appFiles('api')['pnpm-lock.yaml']
      )
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
