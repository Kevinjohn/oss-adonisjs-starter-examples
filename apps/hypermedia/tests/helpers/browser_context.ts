import type { TestContext } from '@japa/runner/core'

/** Mark the contexts that intentionally block scripts for the matrix's network diagnostics. */
export async function createBrowserContext(
  browser: TestContext['browser'],
  options: Parameters<TestContext['browser']['newContext']>[0]
) {
  const context = await browser.newContext(options)
  if (options?.javaScriptEnabled === false) {
    Object.defineProperty(context, Symbol.for('starter-examples.javascript-disabled'), {
      value: true,
    })
  }
  return context
}
