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

/** Resolve the dialect before boot or Ace discovery, without evaluating unrelated values. */
export async function resolveDatabaseConnection(root: URL): Promise<string> {
  const override = process.env.DB_CONNECTION
  if (override !== undefined) return override || 'sqlite'

  for (const { contents } of await new EnvLoader(root).load()) {
    const values = parseEnv(contents)
    if (values.DB_CONNECTION === undefined) continue
    const selector = interpolate(values.DB_CONNECTION, values)
    const connection = selector.startsWith('file:')
      ? await readFile(new URL(selector.slice('file:'.length), root), 'utf8')
      : selector
    return connection || 'sqlite'
  }
  return 'sqlite'
}
