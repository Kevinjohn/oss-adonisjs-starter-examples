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

export const ordinaryDatabaseFromLaunch = process.env.DB_DATABASE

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
  DB_PASSWORD: Env.schema.secret.optional(),
  DB_DATABASE: Env.schema.string.optional(),
  DB_TEST_DATABASE: Env.schema.string.optional(),

  // App
  APP_KEY: Env.schema.secret(),
  APP_URL: Env.schema.string({ format: 'url', tld: false }),

  // Session
  // Server-side sessions only: a saved cookie session would replay after logout.
  SESSION_DRIVER: Env.schema.enum(['database'] as const),
  LIMITER_STORE: Env.schema.enum(['database', 'memory'] as const),

  // Masquerade
  // Comma-separated emails of the accounts that may act as other accounts. Missing means nobody.
  MASQUERADE_OPERATOR_EMAILS: Env.schema.string.optional(),
})

export default env
