import env from '#start/env'
import { resolvePublicOrigin } from '@kevinjohn/adonisjs-origin-guard'

/** Holds the application's public origin from `APP_URL`, validated for the current environment. */
export const publicOrigin = resolvePublicOrigin(
  env.get('APP_URL'),
  env.get('NODE_ENV'),
  'APP_URL'
).origin
