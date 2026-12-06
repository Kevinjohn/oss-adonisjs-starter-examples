import { randomUUID } from 'node:crypto'
import { DateTime } from 'luxon'
import { test } from '@japa/runner'
import app from '@adonisjs/core/services/app'
import db from '@adonisjs/lucid/services/db'
import { AccountKit, errors } from '@kevinjohn/adonisjs-account-kit'
import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import User from '#models/user'
import { AccountAccessInspection } from '#services/account_access_inspection'
import { grantAdmission, grantAdmittedOwner } from '#tests/helpers/admission'
import { truncateDatabase } from '#tests/helpers/database'

test.group('application account access inspection', (group) => {
  group.each.setup(truncateDatabase)

  test('authorizes the caller, handles generic denial, and detects a changed revision', async ({
    assert,
  }) => {
    const owner = await User.create({
      fullName: 'Account Owner',
      email: 'owner@example.test',
      password: 'OwnerPass123!',
      emailVerifiedAt: DateTime.utc(),
    })
    const member = await User.create({
      fullName: 'Account Member',
      email: 'member@example.test',
      password: 'MemberPass123!',
      emailVerifiedAt: DateTime.utc(),
    })
    const target = await User.create({
      fullName: 'Inspected Account',
      email: 'target@example.test',
      password: 'TargetPass123!',
      emailVerifiedAt: DateTime.utc(),
    })
    const inactive = await User.create({
      fullName: 'Inactive Account',
      email: 'inactive@example.test',
      unverifiedEmail: 'inactive@example.test',
      password: 'InactivePass123!',
    })
    await grantAdmittedOwner(owner)
    await grantAdmission(member)
    const inspection = await app.container.make(AccountAccessInspection)

    assert.isNull(await inspection.inspectForOwner(member, target.id))
    const missingUserId = typeof owner.id === 'number' ? 999999 : randomUUID()
    assert.isNull(await inspection.inspectForOwner(owner, missingUserId))

    const inactiveSnapshot = await inspection.inspectForOwner(owner, inactive.id)
    assert.isNotNull(inactiveSnapshot)
    if (!inactiveSnapshot) return
    assert.isFalse(inactiveSnapshot.account.active)

    const first = await inspection.inspectForOwner(owner, target.id)
    assert.isNotNull(first)
    if (!first) return
    assert.isNull(first.revision)
    const unchanged = await inspection.compareRevisionForOwner(owner, target.id, null)
    assert.equal(unchanged.outcome, 'current')
    if (unchanged.outcome !== 'current') return
    assert.isNull(unchanged.snapshot.revision)

    const accountKit = await app.container.make(AccountKit)
    await accountKit.authentication.changeRestriction({
      userId: target.id,
      change: async () => {},
    })

    assert.deepEqual(await inspection.compareRevisionForOwner(member, target.id, first.revision), {
      outcome: 'denied',
    })
    const stale = await inspection.compareRevisionForOwner(owner, target.id, first.revision)
    assert.equal(stale.outcome, 'changed')

    const refreshed = await inspection.inspectForOwner(owner, target.id)
    assert.isNotNull(refreshed)
    if (!refreshed) return
    assert.notEqual(refreshed.revision, first.revision)

    await accountKit.authentication.changeRestriction({
      userId: target.id,
      change: async (_account, trx) => {
        await trx.table('role_assignments').insert({ user_id: target.id, role: 'disabled' })
      },
    })
    assert.isNull(await inspection.inspectForOwner(owner, target.id))
  })

  test('a missing restriction target keeps the released not-found contract', async ({ assert }) => {
    let changed = false
    const error = await kit.authentication
      .changeRestriction({
        userId: 999999,
        change: async () => {
          changed = true
        },
      })
      .catch((failure: unknown) => failure)
    assert.instanceOf(error, errors.E_ACCOUNT_KIT_USER_NOT_FOUND)
    assert.equal((error as { status: number }).status, 404)
    assert.isFalse(changed)
  })

  test('rechecks owner permission before comparing a captured revision', async ({ assert }) => {
    const owner = await User.create({
      fullName: 'Account Owner',
      email: 'owner@example.test',
      password: 'OwnerPass123!',
      emailVerifiedAt: DateTime.utc(),
    })
    const target = await User.create({
      fullName: 'Inspected Account',
      email: 'target@example.test',
      password: 'TargetPass123!',
      emailVerifiedAt: DateTime.utc(),
    })
    await grantAdmittedOwner(owner)
    const inspection = await app.container.make(AccountAccessInspection)
    const captured = await inspection.inspectForOwner(owner, target.id)
    assert.isNotNull(captured)
    if (!captured) return

    await db.from('role_assignments').where('user_id', owner.id).where('role', 'owner').delete()
    assert.deepEqual(
      await inspection.compareRevisionForOwner(owner, target.id, captured.revision),
      {
        outcome: 'denied',
      }
    )
  })

  test('propagates operational inspection failures unchanged', async ({ assert, cleanup }) => {
    const owner = await User.create({
      fullName: 'Account Owner',
      email: 'owner@example.test',
      password: 'OwnerPass123!',
      emailVerifiedAt: DateTime.utc(),
    })
    const target = await User.create({
      fullName: 'Inspected Account',
      email: 'target@example.test',
      password: 'TargetPass123!',
      emailVerifiedAt: DateTime.utc(),
    })
    await grantAdmittedOwner(owner)

    const accountKit = await app.container.make(AccountKit)
    const failure = new Error('inspection database unavailable')
    const fakeAccountKit = {
      authentication: {
        ...accountKit.authentication,
        inspectAccountAccess: async () => {
          throw failure
        },
      },
    } as unknown as AccountKit
    app.container.swap(AccountKit, () => fakeAccountKit)
    cleanup(() => app.container.restore(AccountKit))
    const inspection = await app.container.make(AccountAccessInspection)

    let inspectionError: unknown
    let comparisonError: unknown
    try {
      await inspection.inspectForOwner(owner, target.id)
    } catch (error) {
      inspectionError = error
    }
    try {
      await inspection.compareRevisionForOwner(owner, target.id, null)
    } catch (error) {
      comparisonError = error
    }

    assert.equal(inspectionError, failure)
    assert.equal(comparisonError, failure)
  })
})
