import { parseArgs } from 'node:util'
import { isAbsolute } from 'node:path'
import { SandboxError } from './errors.ts'
import { type readBrowserDiagnostics, readTestCounts } from './e2e_metrics.ts'
import { parsePort } from './test_ports.ts'

export function parseE2eArgs(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      'rc': { type: 'boolean' },
      'packages-dir': { type: 'string' },
      'archives': { type: 'string' },
      'evidence': { type: 'string' },
      'install-browsers': { type: 'boolean', default: false },
      'fail-fast': { type: 'boolean', default: false },
      'port': { type: 'string' },
    },
  })
  const packagesDir = values['packages-dir']
  const archives = values.archives
  const evidence = values.evidence
  if (values.rc && !packagesDir === !archives) {
    throw new SandboxError(
      'Pass exactly one of --packages-dir <directory> or --archives <absolute-manifest-json>'
    )
  }
  if (!values.rc && packagesDir !== undefined) {
    throw new SandboxError('Use test:rc to test packages from --packages-dir')
  }
  if (!values.rc && (archives !== undefined || evidence !== undefined)) {
    throw new SandboxError('Use test:rc to test prepared archives')
  }
  if (archives && !isAbsolute(archives))
    throw new SandboxError('--archives must be an absolute path')
  if (archives && !evidence)
    throw new SandboxError('Pass --evidence <absolute-result-json> with --archives')
  if (evidence && !archives) throw new SandboxError('--evidence requires --archives')
  if (evidence && !isAbsolute(evidence))
    throw new SandboxError('--evidence must be an absolute path')
  return {
    packagesDir,
    archives,
    evidence,
    installBrowsers: values['install-browsers'],
    failFast: values['fail-fast'],
    port: parsePort(values.port, '--port'),
  }
}

export interface E2eObservers {
  onTestOutput: (chunk: string) => void
  onBrowserDiagnostics: (report: ReturnType<typeof readBrowserDiagnostics>) => void
}

export interface E2eCheck {
  name: string
  browser?: boolean
  run: (observers: E2eObservers) => Promise<Record<string, string> | void>
}

export interface E2eEvidenceTarget {
  target: string
  status: 'passed'
  archives: Record<string, string>
  tests: number
}

/** Run one check at a time so the applications can reuse their default HTTP port. */
export async function runE2eMatrix(
  checks: readonly E2eCheck[],
  options: {
    failFast: boolean
    log: (line: string) => void
    table: (rows: object[]) => void
    evidence?: (target: E2eEvidenceTarget) => void
  }
): Promise<boolean> {
  const rows = []
  let passed = true
  for (const check of checks) {
    if (options.failFast && !passed) {
      rows.push({ Kit: check.name, Result: 'Not run' })
      continue
    }
    const start = performance.now()
    options.log(`\n=== ${check.name} ===`)
    let output = ''
    const diagnostics: { report?: ReturnType<typeof readBrowserDiagnostics> } = {}
    let counts: ReturnType<typeof readTestCounts>
    let archives: Record<string, string> | void
    let result = 'PASS'
    try {
      archives = await check.run({
        onTestOutput: (chunk) => (output += chunk),
        onBrowserDiagnostics: (report) => (diagnostics.report = report),
      })
      counts = readTestCounts(output)
      if (!counts?.passed || counts.failed || counts.skipped || counts.cases !== counts.passed)
        throw new SandboxError('Expected every Japa case to pass')
      if (check.browser && !diagnostics.report) {
        throw new SandboxError('No browser diagnostics were collected')
      }
      const browser = diagnostics.report?.counts
      if (browser?.console || browser?.page || browser?.network)
        throw new SandboxError('Browser runtime errors detected')
      if (options.evidence) {
        if (!archives || !Object.keys(archives).length) {
          throw new SandboxError(`${check.name} did not report its selected release archives`)
        }
        options.evidence({
          target: check.name,
          status: 'passed',
          archives,
          tests: counts.passed,
        })
      }
    } catch (error) {
      result = 'FAIL'
      passed = false
      options.log(error instanceof Error ? error.message : String(error))
    }
    counts ??= readTestCounts(output)
    const browser = diagnostics.report
    for (const error of browser?.errors ?? []) options.log(error)
    rows.push({
      'Kit': check.name,
      'Result': result,
      'Seconds': ((performance.now() - start) / 1000).toFixed(1),
      'Cases': counts?.cases ?? '—',
      'Passed': counts?.passed ?? '—',
      'Failed': counts?.failed ?? '—',
      'Skipped': counts?.skipped ?? '—',
      'Console': browser?.counts.console ?? '—',
      'Page': browser?.counts.page ?? '—',
      'Network': browser?.counts.network ?? '—',
      'HTTP 4xx': browser?.counts.httpRefusal ?? '—',
    })
  }
  options.table(rows)
  return passed
}
