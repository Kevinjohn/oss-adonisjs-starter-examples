import app from '@adonisjs/core/services/app'
import type { HttpContext } from '@adonisjs/core/http'
import { AccountKit } from '@kevinjohn/adonisjs-account-kit'
import { defineConfig } from '@kevinjohn/adonisjs-masquerade'
import { accountKitAuthority } from '@kevinjohn/adonisjs-masquerade/account-kit'
import { createManagedGuard } from '@kevinjohn/adonisjs-account-kit/http'
import { LucidControlStore } from '@kevinjohn/adonisjs-masquerade/stores/lucid'
import type User from '#models/user'
import { isMasqueradeOperator } from '#config/operators'
import { accessTokenUserProvider } from '#config/auth'

export const managedGuard = createManagedGuard({
  strategy: 'access_tokens',
  name: 'api',
  async loadUser() {
    const { default: User } = await import('#models/user')
    return User
  },
})

/** Account Kit owns activity, restrictions and credential revisions. IDs are never reused. */
export const nativeAdapter = accountKitAuthority<User>({
  namespace: 'starter',
  incarnation: 'id',
  kit: () => app.container.make(AccountKit),
  managedGuard,
  provider: accessTokenUserProvider,
  ability: 'masquerade',
})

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
      const { default: admission } =
        await import('@kevinjohn/adonisjs-account-admission/services/main')
      return canUseMasqueradePair(pair) && (await admission.isAdmitted(pair.target.id))
    },
    // Edit permission never overrides a sensitive marker or the need for allowMutation.
    async canEdit(pair) {
      return canUseMasqueradePair(pair)
    },
  },
  store: async () => {
    const { default: db } = await import('@adonisjs/lucid/services/db')
    return new LucidControlStore(db.connection())
  },
  contextEnforcement: 'enforce',
  reason: 'optional',
  retention: 'host-managed',
  // This API serves JSON, so there is no page for the built-in masquerade bar.
  bar: false,
})
