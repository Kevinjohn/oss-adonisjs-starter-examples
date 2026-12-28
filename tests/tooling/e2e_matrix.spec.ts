import { test } from '@japa/runner'
import { type E2eObservers, parseE2eArgs, runE2eMatrix } from '../../src/e2e_matrix.ts'
import { readTestCounts } from '../../src/e2e_metrics.ts'

function reportPass({ onTestOutput }: E2eObservers) {
  onTestOutput('Tests  4 passed (4)\n')
  return Promise.resolve()
}

test.group('E2E matrix', () => {
  test('validates candidate and matrix arguments', ({ assert }) => {
    assert.deepEqual(parseE2eArgs(['--rc', '--packages-dir', '/tmp/packages', '--fail-fast']), {
      packagesDir: '/tmp/packages',
      archives: undefined,
      evidence: undefined,
      port: undefined,
      installBrowsers: false,
      failFast: true,
    })
    assert.throws(() => parseE2eArgs(['--rc']), 'Pass exactly one')
    assert.throws(() => parseE2eArgs(['--packages-dir', '/tmp/packages']), 'Use test:rc')
    assert.deepEqual(
      parseE2eArgs(['--rc', '--archives', '/tmp/archives.json', '--evidence', '/tmp/result.json']),
      {
        packagesDir: undefined,
        archives: '/tmp/archives.json',
        evidence: '/tmp/result.json',
        port: undefined,
        installBrowsers: false,
        failFast: false,
      }
    )
    assert.throws(
      () => parseE2eArgs(['--rc', '--archives', 'archives.json', '--evidence', '/tmp/result.json']),
      '--archives must be an absolute path'
    )
    assert.throws(
      () => parseE2eArgs(['--rc', '--archives', '/tmp/archives.json']),
      'Pass --evidence'
    )
    assert.throws(() => parseE2eArgs(['--port', '65536']), 'TCP port')
  })

  test('reads test cases independently from terminal colors', ({ assert }) => {
    assert.deepEqual(
      readTestCounts('\u001b[32mTests\u001b[39m  4 passed, 2 failed, 3 skipped (9)\n'),
      {
        cases: 9,
        passed: 4,
        failed: 2,
        skipped: 3,
      }
    )
    assert.isUndefined(readTestCounts('installation failed\n'))
  })

  test('retains runtime diagnostics on failure and continues to later kits', async ({ assert }) => {
    let rows: object[] = []
    const passed = await runE2eMatrix(
      [
        {
          name: 'browser',
          browser: true,
          async run(observers) {
            await reportPass(observers)
            observers.onBrowserDiagnostics({
              counts: { console: 2, page: 1, network: 0, httpRefusal: 3 },
              errors: ['page: Unhandled error'],
            })
          },
        },
        { name: 'starter', run: reportPass },
      ],
      { failFast: false, log: () => {}, table: (value) => (rows = value) }
    )
    assert.isFalse(passed)
    assert.include(rows[0], { Result: 'FAIL', Console: 2, Page: 1, Network: 0 })
    assert.include(rows[1], { Result: 'PASS', Cases: 4, Passed: 4, Skipped: 0, Console: '—' })
  })

  test('fails fast and distinguishes an unrun kit from an empty successful command', async ({
    assert,
  }) => {
    let rows: object[] = []
    const passed = await runE2eMatrix(
      [
        { name: 'missing-summary', run: async () => {} },
        { name: 'starter', run: reportPass },
      ],
      { failFast: true, log: () => {}, table: (value) => (rows = value) }
    )
    assert.isFalse(passed)
    assert.include(rows[0], { Result: 'FAIL', Cases: '—' })
    assert.deepEqual(rows[1], { Kit: 'starter', Result: 'Not run' })
  })

  test('records both API strategies and the domain run', async ({ assert }) => {
    const evidence: unknown[] = []
    const passed = await runE2eMatrix(
      [
        {
          name: 'apps/api',
          async run(observers) {
            await reportPass(observers)
            observers.onTestOutput('Tests  3 passed (3)\n')
            observers.onTestOutput('Tests  2 passed (2)\n')
            return { '@kevinjohn/adonisjs-example': 'a'.repeat(64) }
          },
        },
      ],
      {
        failFast: false,
        log: () => {},
        table: () => {},
        evidence: (target) => evidence.push(target),
      }
    )
    assert.isTrue(passed)
    assert.deepEqual(evidence, [
      {
        target: 'apps/api',
        status: 'passed',
        archives: { '@kevinjohn/adonisjs-example': 'a'.repeat(64) },
        tests: 9,
      },
    ])
  })

  test('a skipped case in the second strategy prevents release evidence', async ({ assert }) => {
    const evidence: unknown[] = []
    const passed = await runE2eMatrix(
      [
        {
          name: 'apps/api',
          async run(observers) {
            await reportPass(observers)
            observers.onTestOutput('Tests  2 passed, 1 skipped (3)\n')
            return { '@kevinjohn/adonisjs-example': 'a'.repeat(64) }
          },
        },
      ],
      {
        failFast: false,
        log: () => {},
        table: () => {},
        evidence: (target) => evidence.push(target),
      }
    )
    assert.isFalse(passed)
    assert.lengthOf(evidence, 0)
  })
})
