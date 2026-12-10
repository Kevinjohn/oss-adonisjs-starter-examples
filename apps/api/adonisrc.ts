import { indexEntities } from '@adonisjs/core'
import { defineConfig } from '@adonisjs/core/app'
import { generateRegistry } from '@tuyau/core/hooks'
import { indexPolicies } from '@adonisjs/bouncer'
import { defineCommands } from '@kevinjohn/adonisjs-account-admission/define_commands'
import { EnvLoader, EnvParser } from '@adonisjs/core/env'

// Ace also loads this file for setup commands before the app environment can be validated.
async function usesSqliteForBackup() {
  const override = process.env.DB_CONNECTION
  if (override !== undefined) return !override || override === 'sqlite'
  const root = new URL('./', import.meta.url)
  for (const { contents } of await new EnvLoader(root).load()) {
    const { DB_CONNECTION: connection } = await new EnvParser(contents, root).parse()
    if (connection !== undefined) return !connection || connection === 'sqlite'
  }
  return true
}
const usesSqlite = await usesSqliteForBackup()

export default defineConfig({
  /*
  |--------------------------------------------------------------------------
  | Experimental flags
  |--------------------------------------------------------------------------
  |
  | The following features will be enabled by default in the next major release
  | of AdonisJS. You can opt into them today to avoid any breaking changes
  | during upgrade.
  |
  */
  experimental: {},

  /*
  |--------------------------------------------------------------------------
  | Commands
  |--------------------------------------------------------------------------
  |
  | List of ace commands to register from packages. The application commands
  | will be scanned automatically from the "./commands" directory.
  |
  */
  commands: [
    () => import('@adonisjs/core/commands'),
    () => import('@adonisjs/lucid/commands'),
    () => import('@adonisjs/session/commands'),
    () => import('@kevinjohn/adonisjs-account-kit/commands'),
    defineCommands(),
    () => import('@kevinjohn/adonisjs-masquerade/commands'),
    () => import('@kevinjohn/adonisjs-access-control/commands'),
    () => import('@adonisjs/bouncer/commands'),
    ...(usesSqlite ? [() => import('@kevinjohn/adonisjs-sqlite-backup/commands')] : []),
  ],

  /*
  |--------------------------------------------------------------------------
  | Service providers
  |--------------------------------------------------------------------------
  |
  | List of service providers to import and register when booting the
  | application
  |
  */
  providers: [
    () => import('@adonisjs/core/providers/app_provider'),
    () => import('@adonisjs/core/providers/hash_provider'),
    {
      file: () => import('@adonisjs/core/providers/repl_provider'),
      environment: ['repl', 'test'],
    },
    () => import('@adonisjs/core/providers/vinejs_provider'),
    () => import('@adonisjs/session/session_provider'),
    () => import('@adonisjs/shield/shield_provider'),
    () => import('@adonisjs/lucid/database_provider'),
    ...(usesSqlite
      ? [() => import('@kevinjohn/adonisjs-sqlite-backup/sqlite_backup_provider')]
      : []),
    () => import('@adonisjs/cors/cors_provider'),
    () => import('@adonisjs/auth/auth_provider'),
    () => import('@adonisjs/ally/ally_provider'),
    () => import('#providers/api_provider'),
    () => import('#providers/account_deletion_provider'),
    () => import('@adonisjs/limiter/limiter_provider'),
    () => import('@kevinjohn/adonisjs-account-kit/account_kit_provider'),
    () => import('@kevinjohn/adonisjs-account-admission/admission_provider'),
    () => import('#providers/masquerade_native_provider'),
    () => import('@kevinjohn/adonisjs-masquerade/masquerade_provider'),
    () => import('@kevinjohn/adonisjs-access-control/access_control_provider'),
    () => import('@adonisjs/bouncer/bouncer_provider'),
    () => import('@kevinjohn/adonisjs-lucid-soft-delete/lucid_soft_delete_provider'),
  ],

  /*
  |--------------------------------------------------------------------------
  | Preloads
  |--------------------------------------------------------------------------
  |
  | List of modules to import before starting the application.
  |
  */
  preloads: [
    () => import('#start/routes'),
    () => import('#start/kernel'),
    () => import('#start/validator'),
    () => import('#start/masquerade_routes'),
  ],

  /*
  |--------------------------------------------------------------------------
  | Tests
  |--------------------------------------------------------------------------
  |
  | List of test suites to organize tests by their type. Feel free to remove
  | and add additional suites.
  |
  */
  tests: {
    suites: [
      {
        files: ['tests/unit/**/*.spec.{ts,js}'],
        name: 'unit',
        timeout: 2000,
      },
      {
        files: ['tests/functional/**/*.spec.{ts,js}'],
        name: 'functional',
        timeout: 30000,
      },
    ],
    forceExit: false,
  },

  /*
  |--------------------------------------------------------------------------
  | Metafiles
  |--------------------------------------------------------------------------
  |
  | A collection of files you want to copy to the build folder when creating
  | the production build.
  |
  */
  metaFiles: [],

  hooks: {
    init: [
      indexEntities({
        transformers: { enabled: true },
      }),
      generateRegistry(),
      indexPolicies(),
    ],
  },
})
