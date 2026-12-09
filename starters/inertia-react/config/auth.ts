import { defineConfig } from '@adonisjs/auth'
import { accountKitSessionGuard } from '@kevinjohn/adonisjs-account-kit/auth'
import type { InferAuthenticators, InferAuthEvents, Authenticators } from '@adonisjs/auth/types'
import { effectiveSessionGuard } from '@kevinjohn/adonisjs-masquerade/auth'
import { sessionUserProvider } from '@adonisjs/auth/session'

/**
 * The lazy user model loader, shared with `config/account_kit.ts` and `config/masquerade.ts` so
 * config files import no application code themselves.
 */
export const userModel = () => import('#models/user')

/**
 * The one user provider instance shared by the raw `web` guard and Masquerade's Account Kit
 * authority in `config/masquerade.ts`. Masquerade requires the same object in both places. The
 * model stays an inline import so `account-kit:setup` can read it from this file.
 */
export const userProvider = sessionUserProvider({ model: () => import('#models/user') })

const webGuard = accountKitSessionGuard({ provider: userProvider })
const authConfig = defineConfig({
  /**
   * Default guard used when no guard is explicitly specified.
   */
  default: 'web_effective',

  guards: {
    /**
     * Session-based guard for browser authentication.
     */
    web: webGuard,
    web_effective: effectiveSessionGuard(webGuard),
  },
})

/** Registers the native and effective browser session guards. */
export default authConfig

/**
 * Inferring types from the configured auth
 * guards.
 */
declare module '@adonisjs/auth/types' {
  export interface Authenticators extends InferAuthenticators<typeof authConfig> {}
}
declare module '@adonisjs/core/types' {
  interface EventsList extends InferAuthEvents<Authenticators> {}
}
