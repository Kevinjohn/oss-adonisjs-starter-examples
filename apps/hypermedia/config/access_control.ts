import { defineAccessControl } from '@kevinjohn/adonisjs-access-control'
import { fromAccessControlChange } from '@kevinjohn/adonisjs-audit-log/adapters'

/**
 * Roles from lowest to highest; the owner role, when set, is the last one. Each permission key
 * names the lowest role allowed. The keys members:list, members:manage and invitations:manage
 * are required. Renaming or removing a role needs a data migration; see the roles guide.
 */
export default defineAccessControl({
  roles: ['viewer', 'editor', 'admin', 'owner'],
  ownerRole: 'owner',
  users: { table: 'users', keyType: 'integer' },
  scope: { table: 'teams', keyType: 'integer' },
  membershipsTable: 'memberships',
  permissions: {
    team: { read: 'viewer', write: 'editor' },
    members: { list: 'viewer', manage: 'admin' },
    invitations: { manage: 'admin' },
  },
  /**
   * Runs inside the write transaction after each membership change, recording the audit row
   * atomically alongside the membership mutation.
   */
  onMembershipChanged: async (change, trx) => {
    const { default: auditLog } = await import('@kevinjohn/adonisjs-audit-log/services/main')
    await auditLog.record(fromAccessControlChange(change), { client: trx })
  },
})
