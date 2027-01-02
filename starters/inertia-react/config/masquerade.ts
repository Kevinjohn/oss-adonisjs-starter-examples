import type { HttpContext } from '@adonisjs/core/http'
import { createManagedGuard } from '@kevinjohn/adonisjs-account-kit/http'
import { defineConfig } from '@kevinjohn/adonisjs-masquerade'
import { accountKitAuthority } from '@kevinjohn/adonisjs-masquerade/account-kit'
import { LucidControlStore } from '@kevinjohn/adonisjs-masquerade/stores/lucid'
import type User from '#models/user'
import { userModel, userProvider } from '#config/auth'
import { isMasqueradeOperator } from '#config/operators'

/**
 * Account Kit's view of the `web` session guard. Masquerade's Account Kit adapter uses it to
 * check the operator's session against Account Kit's credential revision.
 */
export const managedGuard = createManagedGuard({
  strategy: 'session',
  name: 'web',
  loadUser,
})

async function loadUser() {
  const { default: User } = await userModel()
  return User
}

// Services resolve from the container, so they load once the application has booted.
async function loadAccountKit() {
  const { default: kit } = await import('@kevinjohn/adonisjs-account-kit/services/main')
  return kit
}

/**
 * Account Kit owns the account state. A missing, restricted or inactive account cannot be a
 * target, and a credential change on either account ends an active mode. Account IDs are never
 * reused, so the ID is the account's incarnation.
 */
export const nativeAdapter = accountKitAuthority<User>({
  namespace: 'starter',
  incarnation: 'id',
  kit: loadAccountKit,
  managedGuard,
  provider: userProvider,
})

/** Allows operators to act as accounts without operator or soft-delete administrator privileges. */
function canUseMasqueradePair({
  actor,
  target,
}: {
  actor: { user: User }
  target: { user: User }
}) {
  return (
    isMasqueradeOperator(actor.user) &&
    !isMasqueradeOperator(target.user) &&
    Number(target.user.isSoftDeleteAdmin) !== 1
  )
}

/** Configures the authority, store and permissions for masquerade mode. */
export default defineConfig<User, HttpContext>({
  authority: nativeAdapter.authority,
  permissions: {
    async canMasquerade(pair) {
      return canUseMasqueradePair(pair)
    },
    // An operator may choose "Can edit" when starting. Routes still need the allowMutation marker.
    async canEdit(pair) {
      return canUseMasqueradePair(pair)
    },
  },
  store: async () => {
    const { default: db } = await import('@adonisjs/lucid/services/db')
    return new LucidControlStore(db.connection())
  },
  contextEnforcement: 'enforce',
  // A start reason is optional. Use 'required' when every start must be justified in the audit.
  reason: 'optional',
  retention: 'host-managed',
  // Turn off automatic HTML bar injection because this Inertia React starter renders its own
  // framework-native MasqueradeBanner component from shared props.
  bar: false,
})
