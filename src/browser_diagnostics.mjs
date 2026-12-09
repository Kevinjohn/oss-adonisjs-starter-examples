import { appendFileSync, writeFileSync } from 'node:fs'

/** Attach before Chromium creates any of Japa's pages, including secondary contexts and popups. */
export function recordBrowserDiagnostics(decorators) {
  const file = process.env.E2E_BROWSER_METRICS_FILE
  if (!file) throw new Error('Missing E2E_BROWSER_METRICS_FILE')
  writeFileSync(file, '{"kind":"ready"}\n')
  const seen = new WeakSet()
  const javascriptDisabled = Symbol.for('starter-examples.javascript-disabled')
  const record = (kind, message) => appendFileSync(file, JSON.stringify({ kind, message }) + '\n')
  decorators.register({
    page(page, context) {
      if (seen.has(page)) return
      seen.add(page)
      page.on('console', (message) => {
        if (message.type() !== 'error') return
        const detail = message.text()
        // The browser logs HTTP refusals and deliberate request cancellations independently
        // of the application's console. Keep the refusal count visible in the matrix.
        if (detail === 'Failed to load resource: net::ERR_ABORTED') return
        const refusal = /^Failed to load resource: the server responded with a status of 4\d\d\b/
        record(refusal.test(detail) ? 'httpRefusal' : 'console', detail)
      })
      page.on('pageerror', (error) => record('page', error.message))
      page.on('requestfailed', (request) => {
        const failure = request.failure()?.errorText
        // Navigating, closing a page or canceling an Inertia visit aborts in-flight requests.
        if (failure === 'net::ERR_ABORTED') return
        // Chromium reports disabled script execution as a CSP block in these test contexts.
        if (context[javascriptDisabled] && failure === 'csp' && request.resourceType() === 'script')
          return
        record('network', `${request.method()} ${new URL(request.url()).pathname}: ${failure}`)
      })
      page.on('response', (response) => {
        const status = response.status()
        if (status < 400) return
        const interactive = ['document', 'fetch', 'xhr'].includes(response.request().resourceType())
        // Negative journeys assert 4xx for documents and writes. Assets still have to load.
        if (status >= 500 || !interactive) {
          record('network', `HTTP ${status} ${new URL(response.url()).pathname}`)
        }
      })
    },
  })
}
