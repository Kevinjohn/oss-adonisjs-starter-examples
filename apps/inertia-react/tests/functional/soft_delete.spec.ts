import { test } from '@japa/runner'
import { removeSoftDeleteFaultInjection } from '#tests/helpers/soft_delete_fault'
import database from '@adonisjs/lucid/services/db'
import accessControl from '#config/access_control'
import { UserFactory } from '#database/factories/user_factory'
import limiter from '@adonisjs/limiter/services/main'
import User from '#models/user'
import { setupAccountDatabase } from '../helpers/account_database.js'
import { InertiaSession } from '../helpers/inertia_session.js'
import { cookie, createTeam, dashboard, revision } from '#tests/helpers/soft_delete'
import { captureDatabaseErrors } from '#tests/helpers/database_error_capture'

// Lucid Soft Delete's example spec, on Account Kit's test database.
const password = 'SoftDeletePass123!'
const faultMessage = 'soft delete credential revocation refused'

test.group('soft delete', (group) => {
  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    return async () => {
      try {
        await removeSoftDeleteFaultInjection()
      } finally {
        await cleanup()
      }
    }
  })

  test('an account deletes itself and an administrator restores it', async ({ assert, db }) => {
    const adminAccount = await UserFactory.merge({
      email: 'admin@example.test',
      password,
      isSoftDeleteAdmin: true,
    }).create()
    const member = await UserFactory.merge({ email: 'member@example.test', password }).create()

    const teamId = await createTeam(adminAccount, member)
    const session = new InertiaSession()
    const second = new InertiaSession()
    await session.login(member.email, password)
    await second.login(member.email, password)
    const firstCookie = cookie(await session.request('/dashboard'))
    const secondCookie = cookie(await second.request('/dashboard'))
    assert.isString(firstCookie)
    assert.isString(secondCookie)
    assert.notEqual(firstCookie, secondCookie)
    for (const previous of [firstCookie!, secondCookie!]) {
      const current = await dashboard(previous)
      assert.equal(current.status, 200)
    }
    await db.assertHas('account_sessions', { user_id: member.id }, 2)
    const before = await revision(member)

    await session.props('/account/delete')
    const deleted = await session.request('/account/delete', {})
    assert.equal(deleted.headers.get('location'), '/login')
    assert.isNull(await User.find(member.id))
    const signedOut = await session.request('/dashboard')
    assert.equal(signedOut.headers.get('location'), '/login')
    const loginUrl = new URL('/login', process.env.APP_URL).href
    const refusedLogin = new InertiaSession()
    await refusedLogin.props('/login')
    const refused = await refusedLogin.request(
      '/login',
      { email: member.email, password },
      { referer: loginUrl }
    )
    assert.equal(refused.status, 302)
    assert.equal(refused.headers.get('location'), loginUrl)
    const loginPage = await refusedLogin.request('/login')
    const login = (await loginPage.json()) as { flash?: { error?: string } }
    assert.equal(login.flash?.error, 'Invalid email or password.')
    const refusedDashboard = await refusedLogin.request('/dashboard')
    assert.equal(refusedDashboard.status, 302)
    assert.equal(refusedDashboard.headers.get('location'), '/login')

    const admin = new InertiaSession()
    await admin.login('admin@example.test', password)
    const listed = await admin.props<{
      users: { email: string }[]
      masquerade: { contextToken: string }
    }>('/admin/deleted-users')
    assert.deepEqual(
      listed.users.map((user) => user.email),
      ['member@example.test']
    )
    const restored = await admin.request(`/admin/deleted-users/${member.id}/restore`, {
      _masqueradeContext: listed.masquerade.contextToken,
    })
    assert.equal(restored.headers.get('location'), '/admin/deleted-users')
    assert.isNotNull(await User.find(member.id))
    for (const previous of [firstCookie!, secondCookie!]) {
      const stale = await dashboard(previous)
      assert.equal(stale.headers.get('location'), '/login')
    }
    assert.notEqual(await revision(member), before)
    await db.assertMissing('account_sessions', { user_id: member.id })
    assert.isNull((await accessControl.memberships.find(teamId, member.id)) ?? null)

    const fresh = new InertiaSession()
    await fresh.login(member.email, password)
    const current = await fresh.request('/dashboard')
    assert.equal(current.status, 200)
  })

  test('a sole team owner keeps their account, membership and sign-in', async ({ assert, db }) => {
    const owner = await UserFactory.merge({ email: 'owner@example.test', password }).create()
    const member = await UserFactory.merge({ email: 'member@example.test', password }).create()
    const teamId = await createTeam(owner, member)
    const session = new InertiaSession()
    await session.login(owner.email, password)
    await session.props('/account/delete')
    const before = await revision(owner)
    const refused = await session.request('/account/delete', {})
    assert.equal(refused.status, 409)
    const { errors } = (await refused.json()) as { errors: [{ code: string }] }
    assert.equal(errors[0].code, 'E_ACCESS_CONTROL_LAST_OWNER')
    assert.isNotNull(await User.find(owner.id))
    await db.assertHas('users', { id: owner.id, credentials_changed_at: before })
    await db.assertHas('account_sessions', { user_id: owner.id }, 1)
    const membership = await accessControl.memberships.find(teamId, owner.id)
    assert.equal(membership?.role, 'owner')
    const current = await session.request('/dashboard')
    assert.equal(current.status, 200)
  })

  test('rolls back the soft delete and membership cleanup if sign-in revocation fails', async ({
    assert,
    db,
  }) => {
    const owner = await UserFactory.merge({ email: 'owner@example.test', password }).create()
    const member = await UserFactory.merge({ email: 'member@example.test', password }).create()
    const teamId = await createTeam(owner, member)
    const session = new InertiaSession()
    await session.login(member.email, password)
    await session.props('/account/delete')
    const before = await revision(member)
    const postgres = database.connection().dialect.name === 'postgres'
    const revokingDeletedAccount = `
      EXISTS (
        SELECT 1 FROM users
        WHERE id = OLD.user_id AND deleted_at IS NOT NULL AND credentials_changed_at IS NOT NULL
      ) AND NOT EXISTS (SELECT 1 FROM memberships WHERE user_id = OLD.user_id)
    `
    await database.rawQuery(
      postgres
        ? `
          CREATE FUNCTION reject_soft_delete() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN
            IF ${revokingDeletedAccount} THEN
              RAISE EXCEPTION 'soft delete credential revocation refused';
            END IF;
            RETURN OLD;
          END;
          $$;
          CREATE TRIGGER reject_soft_delete BEFORE DELETE ON account_sessions
          FOR EACH ROW EXECUTE FUNCTION reject_soft_delete()
        `
        : `
          CREATE TRIGGER reject_soft_delete BEFORE DELETE ON account_sessions
          WHEN ${revokingDeletedAccount}
          BEGIN SELECT RAISE(ABORT, 'soft delete credential revocation refused'); END
        `
    )
    const errors = captureDatabaseErrors()
    try {
      const failed = await session.request('/account/delete', {})
      assert.equal(failed.status, 500)
      assert.isTrue(errors.errors.some((message) => message.includes(faultMessage)))
    } finally {
      errors.restore()
      await removeSoftDeleteFaultInjection()
    }

    assert.isNotNull(await User.find(member.id))
    await db.assertHas('users', { id: member.id, credentials_changed_at: before })
    await db.assertHas('account_sessions', { user_id: member.id }, 1)
    const membership = await accessControl.memberships.find(teamId, member.id)
    assert.equal(membership?.role, 'viewer')
    const current = await session.request('/dashboard')
    assert.equal(current.status, 200)
    await session.props('/account/delete')
    const retried = await session.request('/account/delete', {})
    assert.equal(retried.headers.get('location'), '/login')
  })

  test('a non-administrator and a guest cannot list or restore', async ({ assert }) => {
    await UserFactory.merge({ email: 'admin@example.test', password }).create()
    const deleted = await UserFactory.merge({ email: 'deleted@example.test', password }).create()
    await deleted.delete()

    const member = new InertiaSession()
    await member.login('admin@example.test', password)
    const listed = await member.request('/admin/deleted-users')
    assert.equal(listed.status, 403)
    const memberPage = await member.props<{ masquerade: { contextToken: string } }>('/dashboard')
    const refused = await member.request(`/admin/deleted-users/${deleted.id}/restore`, {
      _masqueradeContext: memberPage.masquerade.contextToken,
    })
    assert.equal(refused.status, 403)
    assert.isNull(await User.find(deleted.id))

    const guest = new InertiaSession()
    await guest.props('/login')
    const guestList = await guest.request('/admin/deleted-users')
    assert.equal(guestList.headers.get('location'), '/login')
    const guestRestore = await guest.request(`/admin/deleted-users/${deleted.id}/restore`, {})
    assert.equal(guestRestore.headers.get('location'), '/login')
    assert.isNull(await User.find(deleted.id))
  })

  test('a malformed account ID does not match the restore route', async ({ assert }) => {
    const guest = new InertiaSession()
    await guest.props('/login')
    // A matched route would send a guest to the sign-in page instead.
    const response = await guest.request('/admin/deleted-users/abc/restore', {})
    assert.equal(response.status, 404)
  })
})
