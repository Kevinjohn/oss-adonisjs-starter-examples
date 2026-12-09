import { existsSync, readFileSync } from 'node:fs'

export function readTestCounts(output: string) {
  // Japa adds terminal colors when FORCE_COLOR is enabled.
  // eslint-disable-next-line no-control-regex
  const plain = output.replace(/\u001b\[[0-9;]*m/g, '')
  const summary = /^\s*Tests[ \t]+(.+?)\s*\((\d+)\)[ \t]*$/m.exec(plain)
  if (!summary) return

  const count = (status: string) =>
    Number(new RegExp(`(\\d+) ${status}\\b`).exec(summary[1])?.[1] ?? 0)
  return {
    cases: Number(summary[2]),
    passed: count('passed'),
    failed: count('failed') + count('regressions?'),
    skipped: count('skipped') + count('todo'),
  }
}

export function readBrowserDiagnostics(path: string) {
  if (!existsSync(path)) return
  const counts = { console: 0, page: 0, network: 0, httpRefusal: 0 }
  const errors = []
  const output = readFileSync(path, 'utf8').trimEnd()
  for (const line of output.split('\n')) {
    const event = JSON.parse(line)
    if (Object.hasOwn(counts, event.kind)) {
      counts[event.kind as keyof typeof counts]++
      if (event.kind !== 'httpRefusal') errors.push(`${event.kind}: ${event.message}`)
    }
  }
  return { counts, errors }
}
