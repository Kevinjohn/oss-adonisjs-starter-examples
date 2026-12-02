import { DateTime } from 'luxon'
import { test } from '@japa/runner'
import database from '@adonisjs/lucid/services/db'
import { UserFactory } from '#database/factories/user_factory'
import { authenticate, resetSessionPassword, signIn } from '#tests/helpers/account_credentials'
import { truncateDatabase } from '#tests/helpers/database'
import { responseBody } from '#tests/helpers/response_body'
import { isSessionStrategy } from '#tests/helpers/strategy'

const password = 'DeletionAccess123!'
const replacement = 'UpdatedDeletionAccess123!'

test.group('Account deletion access', (group) => {
  group.each.setup(truncateDatabase)

  test(
    isSessionStrategy
      ? 'rejects a pre-reset session on the deletion and restoration routes'
      : 'rejects a disabled admin bearer token on the deletion and restoration routes',
    async ({ client, assert, db }) => {
      const admin = await UserFactory.merge({
        email: 'deletion-admin@example.test',
        password,
        emailVerifiedAt: DateTime.utc(),
        isSoftDeleteAdmin: true,
      }).create()
      const member = await UserFactory.merge({
        email: 'deleted-member@example.test',
        password,
      }).create()
      await member.delete()

      const existing = await signIn(client, admin.email, password)
      const before = await authenticate(client.visit('deleted_users.deleted_users.index'), existing)
      before.assertStatus(200)
      assert.deepEqual(
        responseBody<{ email: string }[]>(before).map((user) => user.email),
        [member.email]
      )

      if (isSessionStrategy) {
        await resetSessionPassword(client, admin.email, replacement)
      } else {
        await database.table('role_assignments').insert({ user_id: admin.id, role: 'disabled' })
      }

      for (const request of [
        client.visit('deleted_users.deleted_users.index'),
        client.visit('deleted_users.deleted_users.restore', { id: member.id }),
        client.visit('account.account_deletion.destroy'),
      ]) {
        const denied = await authenticate(request, existing)
        denied.assertStatus(401)
        assert.equal(
          responseBody<{ errors: [{ code: string }] }>(denied).errors[0].code,
          'E_INVALID_CREDENTIALS'
        )
      }
      await db.assertModelMissing(member)
      await db.assertModelExists(admin)

      if (!isSessionStrategy) {
        await database
          .from('role_assignments')
          .where({ user_id: admin.id, role: 'disabled' })
          .delete()
      }
      const fresh = await signIn(client, admin.email, isSessionStrategy ? replacement : password)
      const restored = await authenticate(
        client.visit('deleted_users.deleted_users.restore', { id: member.id }),
        fresh
      )
      restored.assertStatus(200)
      await db.assertModelExists(member)
      const deleted = await authenticate(client.visit('account.account_deletion.destroy'), fresh)
      deleted.assertStatus(204)
      await db.assertModelMissing(admin)
    }
  )
})
