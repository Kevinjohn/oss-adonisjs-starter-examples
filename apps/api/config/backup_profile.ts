import app from '@adonisjs/core/services/app'
import { EnvLoader } from '@adonisjs/core/env'
import { readFile } from 'node:fs/promises'
import { parseEnv } from 'node:util'

/** Expands only values referenced by the selector, with shell values taking priority. */
function interpolate(
  value: string,
  values: Record<string, string | undefined>,
  chain = new Set<string>()
): string {
  return value.replace(/\\\$|\$(?:\{([^}]*)\}|([a-zA-Z0-9_]+))/g, (match, braced, bare) => {
    if (match === '\\$') return '$'
    const key = (braced ?? bare).trim()
    if (process.env[key]) return process.env[key]
    if (chain.has(key)) throw new Error(`Circular variable reference in DB_CONNECTION: ${key}`)
    return interpolate(values[key] ?? '', values, new Set([...chain, key]))
  })
}

// Ace also loads this file for setup commands before the app environment can be validated.
export default {
  async usesSqlite() {
    const override = process.env.DB_CONNECTION
    if (override !== undefined) return !override || override === 'sqlite'
    const root = app.appRoot
    for (const { contents } of await new EnvLoader(root).load()) {
      const values = parseEnv(contents)
      if (values.DB_CONNECTION === undefined) continue
      const selector = interpolate(values.DB_CONNECTION, values)
      const connection = selector.startsWith('file:')
        ? await readFile(new URL(selector.slice('file:'.length), root), 'utf8')
        : selector
      return !connection || connection === 'sqlite'
    }
    return true
  },
}
