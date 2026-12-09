import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from '@japa/runner'
import { isFileServingAllowed, normalizePath, resolveConfig } from 'vite'

test('vite denies tmp/ and keeps its default exclusions', async ({ assert }) => {
  const root = fileURLToPath(new URL('../../', import.meta.url))
  const defaults = await resolveConfig({ root, configFile: false }, 'serve')
  const configured = await resolveConfig({ root }, 'serve')

  assert.isTrue(configured.server.fs.strict)
  assert.includeMembers(configured.server.fs.deny, defaults.server.fs.deny)

  for (const file of [
    'tmp/mailbox/nested/.synthetic',
    'tmp/db.sqlite3',
    'tmp/db.sqlite3-wal',
    'tmp/test.sqlite3',
  ]) {
    const path = normalizePath(join(root, file))
    assert.isTrue(isFileServingAllowed(defaults, path), file)
    assert.isFalse(isFileServingAllowed(configured, path), file)
  }
  for (const file of ['tmp-notes/synthetic.txt', 'inertia/tmp/synthetic.ts']) {
    assert.isTrue(isFileServingAllowed(configured, normalizePath(join(root, file))), file)
  }
})
