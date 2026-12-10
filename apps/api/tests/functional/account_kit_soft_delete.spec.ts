import database from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'
import { authenticate, loginRequest, signIn } from '#tests/helpers/account_credentials'
import { credentialRevision, setupMember } from '#tests/helpers/account_kit_soft_delete'
import { truncateDatabase } from '#tests/helpers/database'
import { captureApplicationLogs } from '#tests/helpers/log_capture'
import { isSessionStrategy } from '#tests/helpers/strategy'

const password = 'CombinedPass123!'
const faultMessage = 'soft delete credential revision refused'

async function removeSoftDeleteFaultInjection() {
  if (database.connection().dialect.name === 'postgres') {
    await database.rawQuery(
      'DROP TRIGGER IF EXISTS reject_soft_delete_revision ON users; DROP FUNCTION IF EXISTS reject_soft_delete_revision()'
    )
  } else {
    await database.rawQuery('DROP TRIGGER IF EXISTS reject_soft_delete_revision')
  }
}

test.group('account kit with soft delete', (group) => {
  group.each.setup(async () => {
    // A prior interrupted run can leave test-owned PostgreSQL DDL in a reused database.
    await removeSoftDeleteFaultInjection()
    const cleanup = await truncateDatabase()
    return async () => {
      await removeSoftDeleteFaultInjection()
      await cleanup()
    }
  })

  test('restoring an account leaves its earlier credentials revoked', async ({
    client,
    assert,
    db,
  }) => {
    const { member, other, scope } = await setupMember(password)
    other.isSoftDeleteAdmin = true
    await other.save()
    const first = await signIn(client, member.email, password)
    const second = await signIn(client, member.email, password)
    assert.notDeepEqual(first, second)
    for (const credential of [first, second]) {
      const current = await authenticate(client.visit('account.profile.show'), credential)
      current.assertStatus(200)
    }
    const before = await credentialRevision(member)

    const deleted = await authenticate(client.visit('account.account_deletion.destroy'), first)
    deleted.assertStatus(204)
    await db.assertModelMissing(member)
    const refusedLogin = await loginRequest(client, member.email, password)
    refusedLogin.assertStatus(401)

    const admin = await signIn(client, other.email, password)
    const restored = await authenticate(
      client.visit('deleted_users.deleted_users.restore', { id: member.id }),
      admin
    )
    restored.assertStatus(200)
    for (const credential of [first, second]) {
      const stale = await authenticate(client.visit('account.profile.show'), credential)
      stale.assertStatus(401)
    }

    await db.assertMissing('users', { id: member.id, credentials_changed_at: before })
    await db.assertMissing('account_admissions', { user_id: member.id })
    await db.assertHas('account_admissions', { user_id: other.id, approval_actor_id: null })
    await db.assertMissing('memberships', { scope_id: scope, user_id: member.id })
    if (!isSessionStrategy) {
      await db.assertMissing('auth_access_tokens', { tokenable_id: member.id })
    }

    const fresh = await signIn(client, member.email, password)
    const profile = await authenticate(client.visit('account.profile.show'), fresh)
    profile.assertStatus(200)
    const reports = await authenticate(client.visit('reports.index'), fresh)
    reports.assertStatus(403)
  })

  test('refuses a sole team owner and rolls back admission cleanup', async ({
    client,
    assert,
    db,
  }) => {
    const { member, other, scope } = await setupMember(password, true)
    const credential = await signIn(client, member.email, password)
    const before = await credentialRevision(member)
    const refused = await authenticate(client.visit('account.account_deletion.destroy'), credential)
    refused.assertStatus(409)
    const { errors } = refused.body() as { errors: [{ code: string }] }
    assert.equal(errors[0].code, 'E_ACCESS_CONTROL_LAST_OWNER')
    await db.assertModelExists(member)
    await db.assertHas('users', { id: member.id, credentials_changed_at: before })
    await db.assertHas('account_admissions', { user_id: member.id, approval_status: 'approved' })
    await db.assertHas('account_admissions', { user_id: other.id, approval_actor_id: member.id })
    await db.assertHas('memberships', { scope_id: scope, user_id: member.id, role: 'owner' })
    const current = await authenticate(client.visit('account.profile.show'), credential)
    current.assertStatus(200)
  })

  test('an instance owner needs another owner who can decide admissions', async ({
    client,
    assert,
    db,
  }) => {
    const { member, other, scope } = await setupMember(password)
    await database.table('role_assignments').insert([
      { user_id: member.id, role: 'owner' },
      { user_id: other.id, role: 'owner' },
      { user_id: other.id, role: 'disabled' },
    ])
    const credential = await signIn(client, member.email, password)
    const before = await credentialRevision(member)
    const refused = await authenticate(client.visit('account.account_deletion.destroy'), credential)
    refused.assertStatus(409)
    const { errors } = refused.body() as { errors: [{ code: string }] }
    assert.equal(errors[0].code, 'E_ACCESS_CONTROL_LAST_OWNER')
    await db.assertModelExists(member)
    await db.assertHas('users', { id: member.id, credentials_changed_at: before })
    const current = await authenticate(client.visit('account.profile.show'), credential)
    current.assertStatus(200)
    await db.assertHas('memberships', { scope_id: scope, user_id: member.id, role: 'viewer' })

    await database.from('role_assignments').where({ user_id: other.id, role: 'disabled' }).delete()
    const deleted = await authenticate(client.visit('account.account_deletion.destroy'), credential)
    deleted.assertStatus(204)
    const approver = await signIn(client, other.email, password)
    const admissions = await authenticate(client.visit('account.admissions.index'), approver)
    admissions.assertStatus(200)
  })

  test('rolls back deletion and cleanup if credential invalidation fails', async ({
    client,
    assert,
    db,
  }) => {
    const { member, other, scope } = await setupMember(password)
    const credential = await signIn(client, member.email, password)
    const before = await credentialRevision(member)
    const postgres = database.connection().dialect.name === 'postgres'
    const invalidatingDeletedAccount = `
      OLD.deleted_at IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM account_admissions WHERE user_id = OLD.id)
        AND NOT EXISTS (SELECT 1 FROM memberships WHERE user_id = OLD.id)
    `
    await database.rawQuery(
      postgres
        ? `
          CREATE FUNCTION reject_soft_delete_revision() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN
            IF ${invalidatingDeletedAccount} THEN
              RAISE EXCEPTION 'soft delete credential revision refused';
            END IF;
            RETURN NEW;
          END;
          $$;
          CREATE TRIGGER reject_soft_delete_revision BEFORE UPDATE OF credentials_changed_at ON users
          FOR EACH ROW EXECUTE FUNCTION reject_soft_delete_revision()
        `
        : `
          CREATE TRIGGER reject_soft_delete_revision BEFORE UPDATE OF credentials_changed_at ON users
          WHEN ${invalidatingDeletedAccount}
          BEGIN SELECT RAISE(ABORT, 'soft delete credential revision refused'); END
        `
    )
    const logs = captureApplicationLogs()
    try {
      const failed = await authenticate(
        client.visit('account.account_deletion.destroy'),
        credential
      )
      failed.assertStatus(500)
      assert.include(logs.messages.join(''), faultMessage)
    } finally {
      logs.restore()
      await removeSoftDeleteFaultInjection()
    }

    await db.assertModelExists(member)
    await db.assertHas('users', { id: member.id, credentials_changed_at: before })
    await db.assertHas('account_admissions', { user_id: member.id, approval_status: 'approved' })
    await db.assertHas('account_admissions', { user_id: other.id, approval_actor_id: member.id })
    await db.assertHas('memberships', { scope_id: scope, user_id: member.id, role: 'viewer' })
    const current = await authenticate(client.visit('account.profile.show'), credential)
    current.assertStatus(200)
    const retried = await authenticate(client.visit('account.account_deletion.destroy'), credential)
    retried.assertStatus(204)
  })
})
