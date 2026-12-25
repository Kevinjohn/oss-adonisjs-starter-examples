import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from '@japa/runner'
import { SUPPORTED_KITS } from '../../src/kits.ts'

const root = join(import.meta.dirname, '../..')

function packageManager(folder: string): unknown {
  return JSON.parse(readFileSync(join(root, folder, 'package.json'), 'utf8')).packageManager
}

test('each app pins the same pnpm as the repository, so its lockfile is written by that version', ({
  assert,
}) => {
  const pinned = packageManager('.')
  assert.match(String(pinned), /^pnpm@\d+\.\d+\.\d+$/)
  for (const kit of SUPPORTED_KITS) assert.equal(packageManager(join('apps', kit)), pinned, kit)
})
