import app from '@adonisjs/core/services/app'
import type { HttpContext } from '@adonisjs/core/http'
import { AccountKit } from '@kevinjohn/adonisjs-account-kit'
import { defineConfig } from '@kevinjohn/adonisjs-masquerade'
import { accountKitAuthority } from '@kevinjohn/adonisjs-masquerade/account-kit'
import { createManagedGuard } from '@kevinjohn/adonisjs-account-kit/http'
import { LucidControlStore } from '@kevinjohn/adonisjs-masquerade/stores/lucid'
import type User from '#models/user'
import { isMasqueradeOperator } from '#config/operators'
import { userProvider } from '#config/auth'

/**
 * Account Kit's view of the `web` session guard. Masquerade's Account Kit adapter uses it to
 * check the operator's session against Account Kit's credential revision.
 */
export const managedGuard = createManagedGuard({ strategy: 'session', name: 'web', loadUser })

async function loadUser() {
  const { default: User } = await import('#models/user')
  return User
}

/**
 * Account Kit owns the account state. A missing, restricted or inactive account cannot be a
 * target, and a credential change on either account ends an active mode. Account IDs are never
 * reused, so the ID is the account's incarnation.
 */
const nativeAdapter = accountKitAuthority<User>({
  namespace: 'starter',
  incarnation: 'id',
  kit: () => app.container.make(AccountKit),
  managedGuard,
  provider: userProvider,
})

export { nativeAdapter }

/** Operators may act for any other account, never for another operator. */
function canUseMasqueradePair({
  actor,
  target,
}: {
  actor: { user: User }
  target: { user: User }
}) {
  return isMasqueradeOperator(actor.user) && !isMasqueradeOperator(target.user)
}

export default defineConfig<User, HttpContext>({
  authority: nativeAdapter.authority,
  permissions: {
    async canMasquerade(pair) {
      return canUseMasqueradePair(pair)
    },
    // An operator may choose "Can edit" when starting. Routes still need allowMutation().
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
  // Option 1 (default): the built-in floating bottom masquerade dock with a red glow appears
  // automatically on authenticated HTML responses.
  // Option 2 (custom HTML/CSS/JS folder): set MASQUERADE_BAR_SOURCE=resources/masquerade-bar (or
  // pass `source: 'resources/masquerade-bar'` directly) to use the custom neutral dock in this app.
  bar: {
    describeTarget: ({ target, targetId }) =>
      target?.user.fullName || target?.user.email || `Account #${targetId}`,
    redirectAfterStop: '/masquerade/accounts',
    ...(process.env.MASQUERADE_BAR_SOURCE ? { source: process.env.MASQUERADE_BAR_SOURCE } : {}),
  },
})
