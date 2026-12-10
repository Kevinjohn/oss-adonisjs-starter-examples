/*
|--------------------------------------------------------------------------
| Environment variables service
|--------------------------------------------------------------------------
|
| The `Env.create` method creates an instance of the Env service. The
| service validates the environment variables and also cast values
| to JavaScript data types.
|
*/

import { Env } from '@adonisjs/core/env'

const ordinaryDatabaseFromLaunch = process.env.DB_DATABASE

const env = await Env.create(new URL('../', import.meta.url), {
  // Node
  NODE_ENV: Env.schema.enum(['development', 'production', 'test'] as const),
  PORT: Env.schema.number(),
  HOST: Env.schema.string({ format: 'host' }),
  LOG_LEVEL: Env.schema.string(),

  DB_CONNECTION: Env.schema.enum.optional(['sqlite', 'postgres'] as const),
  DB_HOST: Env.schema.string.optional(),
  DB_PORT: Env.schema.number.optional(),
  DB_USER: Env.schema.string.optional(),
  DB_PASSWORD: Env.schema.string.optional(),
  DB_DATABASE: Env.schema.string.optional(),
  DB_TEST_DATABASE: Env.schema.string.optional(),

  // App
  APP_KEY: Env.schema.secret(),
  APP_URL: Env.schema.string({ format: 'url', tld: false }),

  // Session
  // Session login needs a server-side store, so the cookie store is not allowed.
  SESSION_DRIVER: Env.schema.enum(['memory', 'database'] as const),

  // Masquerade
  // Comma-separated emails of the accounts that may act as other accounts. Missing means nobody.
  MASQUERADE_OPERATOR_EMAILS: Env.schema.string.optional(),

  /*
  |----------------------------------------------------------
  | Variables for configuring the limiter package
  |----------------------------------------------------------
  */
  LIMITER_STORE: Env.schema.enum(['database', 'memory'] as const),
})

function isValidDatabaseName(name: string | undefined): name is string {
  return (
    !!name?.trim() &&
    !name.includes('\0') &&
    Buffer.byteLength(name, 'utf8') <= 63 &&
    Buffer.from(name, 'utf8').toString('utf8') === name
  )
}
const testDatabase = env.get('DB_TEST_DATABASE')
if (env.get('NODE_ENV') === 'test' && env.get('DB_CONNECTION', 'sqlite') === 'postgres') {
  if (!isValidDatabaseName(ordinaryDatabaseFromLaunch)) {
    throw new Error('PostgreSQL tests require an exported, nonblank ordinary DB_DATABASE')
  }
  if (!isValidDatabaseName(testDatabase)) {
    throw new Error('PostgreSQL tests require an explicit, valid DB_TEST_DATABASE')
  }
  if (testDatabase === ordinaryDatabaseFromLaunch || testDatabase === env.get('DB_DATABASE')) {
    throw new Error('DB_TEST_DATABASE must differ from ordinary DB_DATABASE')
  }
}

export default env
