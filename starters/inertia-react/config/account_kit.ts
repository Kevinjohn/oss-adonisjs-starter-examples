import app from '@adonisjs/core/services/app'
import env from '#start/env'
import { publicOrigin } from '#config/public_origin'
import { createDevelopmentNotifications } from '#config/development_mailbox'
import { userModel } from '#config/auth'
import { createActionUrls, createLucidAdapter, defineConfig } from '@kevinjohn/adonisjs-account-kit'
import { accessControlKitCallbacks } from '@kevinjohn/adonisjs-access-control/account-kit'

const environment = app.inProduction ? 'production' : app.inTest ? 'test' : 'development'

const loadUser = async () => {
  const { default: User } = await userModel()
  return User
}

/**
 * The optional starter full name is trimmed and stored on the new user when supplied.
 */
const parseFullName = (data: unknown) => {
  const fullName = (data as { fullName?: unknown } | null)?.fullName
  if (typeof fullName !== 'string' || fullName.trim() === '') return null
  return fullName.trim()
}

/**
 * Team invitations, acceptance, account deletion and export go through Access Control.
 */
const teamCallbacks = accessControlKitCallbacks()

/**
 * Removes the account's team memberships inside the deletion transaction, and refuses a team owner.
 */
export const prepareAccountDeletion = teamCallbacks.onAccountDeletingTransaction

const users = createLucidAdapter(loadUser, {
  mapRegistrationData(data, user) {
    user.fullName = parseFullName(data)
  },
})

/**
 * Writes a private local preview of each account email and refuses to boot in production.
 * Before deploying, replace it with an email transport built with createMailNotifications.
 */
const notify = createDevelopmentNotifications({
  // Tests write to their own mailbox, so `pnpm test` leaves development mail alone.
  directory: app.tmpPath(app.inTest ? 'mailbox-test' : 'mailbox'),
  brandName: 'My App',
  environment,
})

/** Configures Account Kit with the starter’s account and team integration. */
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
    mapFields: (data) => ({ fullName: parseFullName(data) }),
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
  notify,
  /**
   * Account Kit revokes registered sessions and advances the credential revision; the native guard
   * checks both on each request. The app has no separate credential store to update.
   */
  onCredentialsChangedTransaction: async () => {},
})
