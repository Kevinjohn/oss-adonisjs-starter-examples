import { assert } from '@japa/assert'
import app from '@adonisjs/core/services/app'
import type { Config } from '@japa/runner/types'
import { browserClient, decoratorsCollection } from '@japa/browser-client'
import vite from '@adonisjs/vite/services/main'
import { pluginAdonisJS } from '@japa/plugin-adonisjs'
import { dbAssertions } from '@adonisjs/lucid/plugins/db'
import testUtils from '@adonisjs/core/services/test_utils'
import database from '@adonisjs/lucid/services/db'
import { authBrowserClient } from '@adonisjs/auth/plugins/browser_client'
import { sessionBrowserClient } from '@adonisjs/session/plugins/browser_client'

/**
 * This file is imported by the "bin/test.ts" entrypoint file
 */

/**
 * Configure Japa plugins in the plugins array.
 * Learn more - https://japa.dev/docs/runner-config#plugins-optional
 */
const browserDiagnostics = process.env.E2E_BROWSER_DIAGNOSTICS
if (browserDiagnostics) {
  const { recordBrowserDiagnostics } = await import(browserDiagnostics)
  recordBrowserDiagnostics(decoratorsCollection)
}

export const plugins: Config['plugins'] = [
  assert(),
  pluginAdonisJS(app),
  dbAssertions(app),
  browserClient({ runInSuites: ['browser'] }),
  sessionBrowserClient(app),
  authBrowserClient(app),
]

/**
 * Configure lifecycle function to run before and after all the
 * tests.
 *
 * The setup functions are executed before all the tests
 * The teardown functions are executed after all the tests
 */
export const runnerHooks: Required<Pick<Config, 'setup' | 'teardown'>> = {
  setup: [
    async () => {
      await removeInterruptedSoftDeleteFaultInjection()
      if (process.env.E2E_PRODUCTION_ASSETS) {
        await vite.stopDevServer()
        vite.manifest()
      }

      return testUtils.db().truncate()
    },
  ],
  teardown: [],
}

/** Clear only this app's named fault-injection DDL before any test mutates the reused database. */
async function removeInterruptedSoftDeleteFaultInjection() {
  if (database.connection().dialect.name === 'postgres') {
    await database.rawQuery(`
      DO $$
      BEGIN
        IF to_regclass('public.account_sessions') IS NOT NULL THEN
          EXECUTE 'DROP TRIGGER IF EXISTS reject_soft_delete ON public.account_sessions';
        END IF;
        IF to_regprocedure('public.reject_soft_delete()') IS NOT NULL THEN
          DROP FUNCTION public.reject_soft_delete();
        END IF;
      END
      $$
    `)
    return
  }
  await database.rawQuery('DROP TRIGGER IF EXISTS reject_soft_delete')
}

/**
 * Configure suites by tapping into the test suite instance.
 * Learn more - https://japa.dev/docs/test-suites#lifecycle-hooks
 */
export const configureSuite: Config['configureSuite'] = (suite) => {
  if (['browser', 'functional', 'e2e'].includes(suite.name)) {
    return suite.setup(() => testUtils.httpServer().start())
  }
}
