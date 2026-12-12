import type { NotificationCallbacks } from '@kevinjohn/adonisjs-account-kit/types'
import app from '@adonisjs/core/services/app'
import env from '#start/env'
import { publicOrigin } from '#config/public_origin'
import { createDevelopmentNotifications } from '#config/development_mailbox'
import { createActionUrls, createLucidAdapter, defineConfig } from '@kevinjohn/adonisjs-account-kit'
import { accessControlKitCallbacks } from '@kevinjohn/adonisjs-access-control/account-kit'
import {
  fromAccountKitCredentialChange,
  fromAccountKitLifecycle,
  fromAccountKitSessionsRevoked,
} from '@kevinjohn/adonisjs-audit-log/adapters'

const environment = app.inProduction ? 'production' : app.inTest ? 'test' : 'development'

const loadUser = async () => {
  const { default: User } = await import('#models/user')
  return User
}

/**
 * The optional starter full name is trimmed and stored on the new user when supplied.
 */
const fullNameFrom = (data: unknown) => {
  const fullName = (data as { fullName?: unknown } | null)?.fullName
  if (typeof fullName !== 'string' || fullName.trim() === '') return null
  return fullName.trim()
}

/**
 * Team invitations, acceptance, account deletion and export go through Access Control.
 */
const teamCallbacks = accessControlKitCallbacks()

export const prepareAccountDeletion = teamCallbacks.onAccountDeletingTransaction

const users = createLucidAdapter(loadUser, {
  mapRegistrationData(data, user) {
    user.fullName = fullNameFrom(data)
  },
})

/**
 * Test seam: the kit freezes the notification callbacks it resolves from this file, so tests
 * replace entries in `notifyOverrides`. The kit calls through it at call time. When copying this
 * file, drop `notifyOverrides`, `lifecycleOverrides` and the wrappers built from them, and pass
 * the application's callbacks to `defineConfig` directly.
 */
export const notifyOverrides: NotificationCallbacks = createDevelopmentNotifications({
  directory: app.tmpPath('mailbox'),
  brandName: 'My App',
  environment,
})

const overridable = notifyOverrides as unknown as Record<string, (...args: unknown[]) => unknown>
const notify = Object.fromEntries(
  Object.keys(notifyOverrides).map((name) => [
    name,
    (...args: unknown[]) => overridable[name](...args),
  ])
) as unknown as NotificationCallbacks

/** Test seam for the lifecycle observer; the kit freezes its configuration. */
export const lifecycleOverrides: { run?: (event: unknown) => Promise<void> } = {}

export default defineConfig({
  users,
  enabled: [
    'passwordReset',
    'emailVerification',
    'emailPasswordManagement',
    'registration',
    'invitations',
    'sessionManagement',
  ],
  registration: {
    availability: 'open',
    mapFields: (data) => ({ fullName: fullNameFrom(data) }),
  },
  authentication: {
    strategy: 'session',
    guard: 'web',
    /**
     * Every account may sign in. Return false here to block an account.
     */
    canAccess: async () => true,
  },
  sessionManagement: { idleExpiry: '30d' },
  limiterSecret: env.get('APP_KEY'),
  /**
   * Team admins and owners invite to their team; Access Control answers every invitation check.
   */
  authorize: teamCallbacks.authorize,
  onInvitationAccepted: teamCallbacks.onInvitationAccepted,
  onAccountDeletingTransaction: prepareAccountDeletion,
  exportAccountData: teamCallbacks.exportAccountData,
  /**
   * Links are built from APP_URL only, and must use HTTPS outside localhost.
   */
  urls: createActionUrls({
    backendOrigin: publicOrigin,
    appFrontendUrl: publicOrigin,
    environment,
    // These server-rendered landing routes read proofs from the path on GET and POST.
    tokenPlacement: 'path',
    destinations: {
      passwordReset: 'reset-password',
      emailVerification: 'verify-email',
      invitation: 'invitation',
      emailChange: 'confirm-email',
    },
  }),
  /**
   * Writes a private local preview and refuses to boot in production.
   * Before deploying, configure an email transport with createMailNotifications.
   */
  notify,
  /**
   * Account Kit revokes registered sessions and advances the credential revision; the native guard
   * checks both on each request. The app has no separate credential store to update.
   */
  onCredentialsChangedTransaction: async (user, context, trx) => {
    const { default: auditLog } = await import('@kevinjohn/adonisjs-audit-log/services/main')
    await auditLog.record(fromAccountKitCredentialChange(user, context), { client: trx })
  },
  onSessionsRevokedTransaction: async (user, context, trx) => {
    const { default: auditLog } = await import('@kevinjohn/adonisjs-audit-log/services/main')
    await auditLog.record(fromAccountKitSessionsRevoked(user, context), { client: trx })
  },
  onLifecycleNotification: async (event) => {
    await lifecycleOverrides.run?.(event)
    const { default: auditLog } = await import('@kevinjohn/adonisjs-audit-log/services/main')
    await auditLog.record(fromAccountKitLifecycle(event))
  },
})
