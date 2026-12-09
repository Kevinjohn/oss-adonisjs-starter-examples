import { pathToFileURL } from 'node:url'
import { mock } from 'node:test'
import app from '@adonisjs/core/services/app'
import { test } from '@japa/runner'
import { router } from '@inertiajs/react'

test('revalidates restored identity pages but preserves same-page fragment navigation', async ({
  assert,
  cleanup,
}) => {
  const events = new EventTarget()
  let reloads = 0
  const location = {
    href: 'http://localhost/teams/1#members',
    reload: () => reloads++,
  }
  const dataset: Record<string, string> = {}
  const storage = new Map<string, string>()
  const globals = {
    window: { location, addEventListener: events.addEventListener.bind(events) },
    document: { documentElement: { dataset } },
    sessionStorage: {
      getItem: (key: string) => storage.get(key),
      setItem: (key: string, value: string) => storage.set(key, value),
    },
  }
  for (const [name, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true })
    cleanup(() => {
      if (previous) Object.defineProperty(globalThis, name, previous)
      else Reflect.deleteProperty(globalThis, name)
    })
  }
  let navigate: (() => void) | undefined
  const subscription = mock.method(router, 'on', (event: string, listener: () => void) => {
    if (event === 'navigate') navigate = listener
    return () => {}
  })
  cleanup(() => subscription.mock.restore())

  // The frontend has its own TypeScript project. Import its source through the runtime loader.
  const { installMasqueradeHistoryRecovery }: { installMasqueradeHistoryRecovery(): void } =
    await import(pathToFileURL(app.makePath('inertia/masquerade_history.ts')).href)
  installMasqueradeHistoryRecovery()
  navigate?.()
  location.href = 'http://localhost/teams/1#overview'
  events.dispatchEvent(new Event('popstate'))
  assert.equal(reloads, 0)

  location.href = 'http://localhost/teams/1?page=2#overview'
  events.dispatchEvent(new Event('popstate'))
  assert.equal(reloads, 1)
  assert.equal(dataset.identityPending, 'true')

  storage.clear()
  location.href = 'http://localhost/admin/deleted-users'
  navigate?.()
  location.href = 'http://localhost/dashboard'
  events.dispatchEvent(new Event('popstate'))
  assert.equal(reloads, 2)
})
