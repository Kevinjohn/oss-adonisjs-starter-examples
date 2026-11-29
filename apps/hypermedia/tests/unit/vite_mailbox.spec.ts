import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from '@japa/runner'
import { isFileServingAllowed, normalizePath, resolveConfig } from 'vite'

test('vite denies the private mailbox and keeps its default exclusions', async ({ assert }) => {
  const root = fileURLToPath(new URL('../../', import.meta.url))
  const defaults = await resolveConfig({ root, configFile: false }, 'serve')
  const configured = await resolveConfig({ root }, 'serve')

  assert.isTrue(configured.server.fs.strict)
  assert.includeMembers(configured.server.fs.deny, defaults.server.fs.deny)
  assert.include(configured.server.fs.deny, '**/tmp/mailbox/**')

  const preview = normalizePath(join(root, 'tmp/mailbox/nested/.synthetic'))
  const neighbor = normalizePath(join(root, 'tmp/mailbox-other/synthetic.txt'))
  assert.isTrue(isFileServingAllowed(defaults, preview))
  assert.isFalse(isFileServingAllowed(configured, preview))
  assert.isTrue(isFileServingAllowed(configured, neighbor))
})
