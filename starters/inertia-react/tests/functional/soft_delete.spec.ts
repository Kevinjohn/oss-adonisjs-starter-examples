import { test } from '@japa/runner'
import database from '@adonisjs/lucid/services/db'
import accessControl from '#config/access_control'
import { UserFactory } from '#database/factories/user_factory'
import limiter from '@adonisjs/limiter/services/main'
import { setupAccountDatabase } from '#tests/helpers/account_database'
import { InertiaSession } from '#tests/helpers/inertia_session'
import { readCredentialsRevision } from '#tests/helpers/credentials_revision'
import { fetchDashboard, getSessionCookie } from '#tests/helpers/session_cookie'
import { createTeam } from '#tests/helpers/teams'

// Lucid Soft Delete's example spec, on Account Kit's test database.
const password = 'SoftDeletePass123!'

test.group('soft delete', (group) => {
  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    return async () => {
      await cleanup()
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
    const firstCookie = getSessionCookie(await session.request('/dashboard'))
    const secondCookie = getSessionCookie(await second.request('/dashboard'))
    assert.isString(firstCookie)
    assert.isString(secondCookie)
    assert.notEqual(firstCookie, secondCookie)
    for (const previous of [firstCookie!, secondCookie!]) {
      const current = await fetchDashboard(previous)
      assert.equal(current.status, 200)
    }
    await db.assertHas('account_sessions', { user_id: member.id }, 2)
    const before = await readCredentialsRevision(member)

    await session.readProps('/account/delete')
    const deleted = await session.request('/account/delete', {})
    assert.equal(deleted.headers.get('location'), '/login')
    await db.assertMissing('users', { id: member.id, deleted_at: null })
    const signedOut = await session.request('/dashboard')
    assert.equal(signedOut.headers.get('location'), '/login')
    await assert.rejects(() => new InertiaSession().login(member.email, password))

    const admin = new InertiaSession()
    await admin.login('admin@example.test', password)
    const listed = await admin.readProps<{ users: { email: string }[] }>('/admin/deleted-users')
    assert.deepEqual(
      listed.users.map((user) => user.email),
      ['member@example.test']
    )
    const restored = await admin.request(`/admin/deleted-users/${member.id}/restore`, {})
    assert.equal(restored.headers.get('location'), '/admin/deleted-users')
    await db.assertHas('users', { id: member.id, deleted_at: null })
    for (const previous of [firstCookie!, secondCookie!]) {
      const stale = await fetchDashboard(previous)
      assert.equal(stale.headers.get('location'), '/login')
    }
    await db.assertMissing('users', { id: member.id, credentials_changed_at: before })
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
    const login = await session.login(owner.email, password)
    await session.readProps('/account/delete')
    const before = await readCredentialsRevision(owner)

    const cookies = login.headers.getSetCookie().map((cookie) => cookie.split(';', 1)[0])
    const xsrfCookie = cookies.find((cookie) => cookie.startsWith('XSRF-TOKEN='))
    assert.isDefined(xsrfCookie)
    const jsonRefused = await fetch(new URL('/account/delete', process.env.APP_URL!), {
      method: 'POST',
      headers: {
        'accept': 'application/json',
        'cookie': cookies.join('; '),
        'content-type': 'application/json',
        'origin': process.env.APP_URL!,
        'x-xsrf-token': decodeURIComponent(xsrfCookie!.slice('XSRF-TOKEN='.length)),
      },
      body: JSON.stringify({}),
      redirect: 'manual',
    })
    assert.equal(jsonRefused.status, 409)
    // The unhandled access-control exception preserves its structured JSON error contract.
    const jsonBody = (await jsonRefused.json()) as { errors: [{ code: string }] }
    assert.equal(jsonBody.errors[0].code, 'E_ACCESS_CONTROL_LAST_OWNER')

    const refused = await session.request('/account/delete', {})
    assert.equal(refused.status, 302)
    assert.equal(refused.headers.get('location'), '/account/delete')
    const deletePage = await session.request('/account/delete')
    const flashed = (await deletePage.json()) as { flash: { error?: string } }
    assert.equal(
      flashed.flash.error,
      'Transfer ownership of your teams before deleting your account.'
    )
    await db.assertHas('users', { id: owner.id, deleted_at: null })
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
    await session.readProps('/account/delete')
    const before = await readCredentialsRevision(member)
    await database.rawQuery('DROP TRIGGER IF EXISTS reject_soft_delete')
    await database.rawQuery(`
      CREATE TRIGGER reject_soft_delete BEFORE DELETE ON account_sessions
      WHEN EXISTS (
        SELECT 1 FROM users
        WHERE id = OLD.user_id AND deleted_at IS NOT NULL AND credentials_changed_at IS NOT NULL
      ) AND NOT EXISTS (SELECT 1 FROM memberships WHERE user_id = OLD.user_id)
      BEGIN SELECT RAISE(ABORT, 'soft delete credential revocation refused'); END
    `)
    try {
      const failed = await session.request('/account/delete', {})
      assert.equal(failed.status, 500)
    } finally {
      await database.rawQuery('DROP TRIGGER reject_soft_delete')
    }

    await db.assertHas('users', { id: member.id, deleted_at: null })
    await db.assertHas('users', { id: member.id, credentials_changed_at: before })
    await db.assertHas('account_sessions', { user_id: member.id }, 1)
    const membership = await accessControl.memberships.find(teamId, member.id)
    assert.equal(membership?.role, 'viewer')
    const current = await session.request('/dashboard')
    assert.equal(current.status, 200)
    await session.readProps('/account/delete')
    const retried = await session.request('/account/delete', {})
    assert.equal(retried.headers.get('location'), '/login')
  })

  test('a non-administrator and a guest cannot list or restore', async ({ assert, db }) => {
    await UserFactory.merge({ email: 'admin@example.test', password }).create()
    const deleted = await UserFactory.merge({ email: 'deleted@example.test', password }).create()
    await deleted.delete()

    const member = new InertiaSession()
    await member.login('admin@example.test', password)
    const listed = await member.request('/admin/deleted-users')
    assert.equal(listed.status, 403)
    // Bouncer answers a refused form submission by redirecting back with the refusal flashed.
    const refused = await member.request(`/admin/deleted-users/${deleted.id}/restore`, {})
    assert.equal(refused.status, 302)
    const memberDashboard = await member.request('/dashboard')
    const after = (await memberDashboard.json()) as { flash: { error?: string } }
    assert.equal(after.flash.error, 'Only a soft delete administrator can manage deleted accounts')
    await db.assertMissing('users', { id: deleted.id, deleted_at: null })

    const guest = new InertiaSession()
    await guest.readProps('/login')
    const guestList = await guest.request('/admin/deleted-users')
    assert.equal(guestList.headers.get('location'), '/login')
    const guestRestore = await guest.request(`/admin/deleted-users/${deleted.id}/restore`, {})
    assert.equal(guestRestore.headers.get('location'), '/login')
    await db.assertMissing('users', { id: deleted.id, deleted_at: null })
  })
})
