import { existsSync, readFileSync } from 'node:fs'

export function readTestCounts(output: string) {
  // Japa adds terminal colors when FORCE_COLOR is enabled.
  // eslint-disable-next-line no-control-regex
  const plain = output.replace(/\u001b\[[0-9;]*m/g, '')
  const totals = { cases: 0, passed: 0, failed: 0, skipped: 0 }
  let found = false
  for (const summary of plain.matchAll(/^[ \t]*Tests[ \t]+(.+?)\s*\((\d+)\)[ \t]*$/gm)) {
    found = true
    const count = (status: string) =>
      Number(new RegExp(`(\\d+) ${status}\\b`).exec(summary[1])?.[1] ?? 0)
    totals.cases += Number(summary[2])
    totals.passed += count('passed')
    totals.failed += count('failed') + count('regressions?')
    totals.skipped += count('skipped') + count('todo')
  }
  if (found) return totals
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
