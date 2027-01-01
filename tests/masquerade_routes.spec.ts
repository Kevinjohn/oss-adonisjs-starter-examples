import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from '@japa/runner'

const root = join(import.meta.dirname, '..')

// Masquerade's configure command looks for exactly this file and preload. Without them it
// registers the routes a second time and the app no longer boots.
test('{$self} keeps the Masquerade routes where configure finds them')
  .with([
    'apps/api',
    'apps/hypermedia',
    'apps/inertia-react',
    'apps/inertia-vue',
    'starters/inertia-react',
  ])
  .run(({ assert }, app) => {
    assert.isTrue(existsSync(join(root, app, 'start/masquerade_routes.ts')))
    const config = readFileSync(join(root, app, 'adonisrc.ts'), 'utf8')
    assert.include(config, "() => import('#start/masquerade_routes')")
  })
