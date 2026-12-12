import type { AccountUser, NotificationCallbacks, Trx } from '@kevinjohn/adonisjs-account-kit/types'
/* eslint-disable @unicorn/no-await-expression-member -- Keep the transaction-aware Lucid query and result together in the adapter callbacks. */

import app from '@adonisjs/core/services/app'
import env from '#start/env'
import { publicOrigin } from '#config/public_origin'
import { createLucidAdapter, defineConfig } from '@kevinjohn/adonisjs-account-kit'
import { withAdmissionCleanup, withInvitationEvidence } from '@kevinjohn/adonisjs-account-admission'
import { fromAccountKitLifecycle } from '@kevinjohn/adonisjs-audit-log/adapters'
import { notifications } from '#services/account_kit_notifications'
import { createNotify } from '#config/account_kit_notifications'
import { onCredentialsChangedTransaction } from '#config/account_kit_credential_notice'
import { accessControlKitCallbacks } from '@kevinjohn/adonisjs-access-control/account-kit'
import { canAccess, exportAccountData } from '#services/account_kit_authorization'
import { readRegistrationFullName } from '#services/registration_fields'
import { referencePasswordLimits } from '#validators/password'
import { createAllyProviderAdapter } from '#services/social_provider'

// Tests swap Ally for a deterministic fixture; production never loads test code.
const socialProvider = app.inTest
  ? (await import('#tests/helpers/social_provider_fixture')).fixtureProvider
  : createAllyProviderAdapter

const authStrategy = env.get('ACCOUNT_KIT_AUTH_STRATEGY') ?? 'access_tokens'
const accountUrl = (path: string, token: string) =>
  new URL(`api/v1/auth/${path}/${encodeURIComponent(token)}`, publicOrigin).toString()

if (authStrategy === 'session' && env.get('SESSION_DRIVER') !== 'database') {
  throw new Error(
    'account_kit: session authentication requires SESSION_DRIVER=database for live admission checks'
  )
}

/**
 * Demo notifier: outside development it sends no email and keeps each link in process memory.
 * Replace `notify` with the application's mailer before copying this file.
 *
 * Test seam: the kit freezes the notification callbacks it resolves from this file, so tests
 * replace entries in `notifyOverrides`. The kit calls through it at call time.
 */
export const notifyOverrides = createNotify(accountUrl) as NotificationCallbacks
const overridable = notifyOverrides as unknown as Record<string, (...args: unknown[]) => unknown>
const notify = Object.fromEntries(
  Object.keys(notifyOverrides).map((name) => [
    name,
    (...args: unknown[]) => overridable[name](...args),
  ])
) as unknown as NotificationCallbacks

/**
 * Team invitations, acceptance and account deletion go through Access Control. Instance roles
 * (the owner and disabled accounts) stay in the example's `role_assignments` table.
 */
const teamCallbacks = accessControlKitCallbacks()

const prepareTeamAndAdmission = withAdmissionCleanup(teamCallbacks.onAccountDeletingTransaction)

export async function prepareAccountDeletion(user: AccountUser, trx: Trx) {
  const ownership = await app.container.make('instance_ownership')
  await ownership.assertCanDelete(user.id, trx)
  await prepareTeamAndAdmission(user, trx)
}

const loadUser = async () => (await import('#models/user')).default
const users = createLucidAdapter(loadUser, {
  mapRegistrationData(data, user) {
    const fullName = readRegistrationFullName(data)
    user.fullName = fullName
  },
})

export default defineConfig({
  passwordPolicy: referencePasswordLimits,
  enabled: [
    'passwordReset',
    'emailVerification',
    'invitations',
    'emailPasswordManagement',
    'registration',
    'socialAuthentication',
  ],
  users,
  registration: {
    availability: 'open',
    mapFields(data) {
      const fullName = readRegistrationFullName(data)
      if (fullName && fullName.length > 255)
        throw new Error('A full name of at most 255 characters is allowed')
      return { fullName }
    },
  },
  socialAuthentication: {
    providers: { google: socialProvider('google'), github: socialProvider('github') },
  },
  authentication: {
    strategy: authStrategy,
    guard: authStrategy === 'session' ? 'web' : 'api',
    ...(authStrategy === 'access_tokens' ? { tokenExpiresIn: '1d', tokenAbilities: ['*'] } : {}),
    canAccess,
  },
  limiterSecret: env.get('APP_KEY'),
  // The functional suite sends many requests from one client; production keeps the package
  // default of five requests per 15 minutes.
  ...(app.inTest ? { throttle: { requests: 100, duration: '15m' } } : {}),
  authorize: teamCallbacks.authorize,
  urls: {
    passwordReset: (token) => accountUrl('password-reset', token),
    emailVerification: (token) => accountUrl('email-verification', token),
    invitation: (token) => accountUrl('invitations', token),
    emailChange: (token) => accountUrl('email-change', token),
  },
  notify,
  // Records invitation evidence for admission, then creates the team membership, in the
  // acceptance transaction.
  onInvitationAccepted: withInvitationEvidence(teamCallbacks.onInvitationAccepted),
  onAccountDeletingTransaction: prepareAccountDeletion,
  // Inactive here: it runs only when `dataExport` is enabled.
  exportAccountData,
  onCredentialsChangedTransaction,
  onLifecycleNotification: async (event) => {
    await notifications.recordLifecycle(event)
    const { default: auditLog } = await import('@kevinjohn/adonisjs-audit-log/services/main')
    await auditLog.record(fromAccountKitLifecycle(event))
  },
})
