import { createHash, randomBytes } from 'node:crypto'
import strictAssert from 'node:assert/strict'
import { test } from '@japa/runner'
import database from '@adonisjs/lucid/services/db'
import { UserFactory } from '#database/factories/user_factory'
import type User from '#models/user'
import { InertiaSession } from '#tests/helpers/inertia_session'
import { setupAccountDatabase } from '#tests/helpers/account_database'

const origin = process.env.APP_URL!

test.group('proof response headers and recovery', (group) => {
  async function makeProof(user: User) {
    const token = randomBytes(40).toString('base64url')
    const now = new Date()
    await database.table('password_reset_tokens').insert({
      tokenable_id: user.id,
      email: user.email,
      hash: createHash('sha256').update(token).digest('hex'),
      created_at: now.toISOString(),
      expires_at: new Date(now.getTime() + 3600000).toISOString(),
    })
    return `/reset-password/${token}`
  }

  group.each.setup(setupAccountDatabase)

  function assertProofHeaders(response: Response) {
    strictAssert.equal(response.headers.get('cache-control'), 'no-store')
    strictAssert.equal(response.headers.get('referrer-policy'), 'no-referrer')
  }

  test('sends proof headers on inspection, validation recovery, redirect, and CSRF failure', async ({
    assert,
  }) => {
    const user = await UserFactory.merge({ email: 'proof@example.test' }).create()
    const path = await makeProof(user)
    const session = new InertiaSession()

    await session.readProps(path)
    const inspected = await session.request(path)
    assertProofHeaders(inspected)
    assert.equal(inspected.status, 200)

    const invalid = await session.request(path, {
      password: 'short',
      passwordConfirmation: 'short',
    })
    assertProofHeaders(invalid)
    assert.equal(invalid.status, 302)
    assert.equal(new URL(invalid.headers.get('location')!, origin).pathname, path)

    const csrf = await fetch(new URL(path, origin), {
      method: 'POST',
      headers: { 'accept': 'text/html', 'content-type': 'application/json', 'x-inertia': 'true' },
      body: JSON.stringify({ password: 'LongPass123!', passwordConfirmation: 'LongPass123!' }),
      redirect: 'manual',
    })
    assertProofHeaders(csrf)
    assert.equal(csrf.status, 302)
    assert.equal(new URL(csrf.headers.get('location')!, origin).pathname, path)

    const invalidProof = await session.request('/reset-password/not-a-proof', {
      password: 'NeverStoreThis123!',
      passwordConfirmation: 'NeverStoreThis123!',
    })
    assertProofHeaders(invalidProof)
    assert.equal(invalidProof.status, 302)
    assert.equal(
      new URL(invalidProof.headers.get('location')!, origin).pathname,
      '/forgot-password'
    )
    assert.ok(!invalidProof.headers.get('location')?.includes('NeverStoreThis123!'))

    const invalidInvitationToken = randomBytes(40).toString('base64url')
    const invalidInvitation = await fetch(
      new URL(`/invitation/${invalidInvitationToken}`, origin),
      {
        method: 'POST',
        headers: {
          'accept': 'text/html',
          'content-type': 'application/json',
          'x-inertia': 'true',
        },
        body: JSON.stringify({
          fullName: 'Proof User',
          password: 'NeverStoreThis123!',
          passwordConfirmation: 'NeverStoreThis123!',
        }),
        redirect: 'manual',
      }
    )
    assertProofHeaders(invalidInvitation)
    assert.equal(invalidInvitation.status, 302)
    assert.equal(
      new URL(invalidInvitation.headers.get('location')!, origin).href,
      new URL('/login', origin).href
    )
  })
})
