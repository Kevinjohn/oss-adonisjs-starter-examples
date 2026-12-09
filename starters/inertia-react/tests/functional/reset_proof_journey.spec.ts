import { createHash, randomBytes } from 'node:crypto'
import { test } from '@japa/runner'
import { errors as authErrors } from '@adonisjs/auth'
import database from '@adonisjs/lucid/services/db'
import { UserFactory } from '#database/factories/user_factory'
import User from '#models/user'
import { setupAccountDatabase } from '#tests/helpers/account_database'
import { InertiaSession } from '#tests/helpers/inertia_session'

const password = 'ReplacementPass123!'
const replayPassword = 'SecondReplacement123!'
const origin = process.env.APP_URL!

type ProofPageProps = { valid: boolean; user?: { id: number } }

/** Whether a made reset proof has already expired. */
type ResetProofOptions = { expired?: boolean }

test.group('reset proof HTTP journey', (group) => {
  async function makeResetProof(user: User, { expired = false }: ResetProofOptions = {}) {
    const token = randomBytes(40).toString('base64url')
    const hash = createHash('sha256').update(token).digest('hex')
    const now = new Date()
    await database.table('password_reset_tokens').insert({
      tokenable_id: user.id,
      email: user.email,
      hash,
      created_at: now.toISOString(),
      expires_at: new Date(now.getTime() + (expired ? -1000 : 3600000)).toISOString(),
    })
    return { token, hash, path: `/reset-password/${token}` }
  }

  group.each.setup(setupAccountDatabase)

  test('a guest inspects a valid proof without consuming it and completes once', async ({
    assert,
    db,
  }) => {
    const owner = await UserFactory.merge({
      fullName: 'Proof Owner',
      email: 'owner@example.test',
      password: 'OldPass123!',
    }).create()
    const proof = await makeResetProof(owner)
    const session = new InertiaSession()
    const firstInspection = await session.readProps<ProofPageProps>(proof.path)
    assert.equal(firstInspection.valid, true)
    const secondInspection = await session.readProps<ProofPageProps>(proof.path)
    assert.equal(secondInspection.valid, true)
    await db.assertHas('password_reset_tokens', { hash: proof.hash })

    const form = { password, passwordConfirmation: password }
    const foreign = await session.request(proof.path, form, 'POST', {
      'origin': 'null',
      'sec-fetch-site': 'same-site',
    })
    assert.equal(foreign.status, 403)
    await db.assertHas('password_reset_tokens', { hash: proof.hash })

    // A no-referrer proof form can serialize its origin as null on a same-origin POST.
    const done = await session.request(proof.path, form, 'POST', {
      'origin': 'null',
      'sec-fetch-site': 'same-origin',
    })
    assert.equal(done.status, 302)
    assert.include(done.headers.get('location')!, '/login')
    await db.assertMissing('password_reset_tokens', { hash: proof.hash })
    const consumed = await session.readProps<ProofPageProps>(proof.path)
    assert.equal(consumed.valid, false)
  })

  for (const sameAccount of [true, false]) {
    test(`a signed-in ${sameAccount ? 'owner' : 'different user'} keeps identity during inspection then signs out on completion`, async ({
      assert,
      db,
    }) => {
      const owner = await UserFactory.merge({
        fullName: 'Proof Owner',
        email: `owner-${sameAccount}@example.test`,
        password: 'OldPass123!',
      }).create()
      const other = await UserFactory.merge({
        fullName: 'Other User',
        email: `other-${sameAccount}@example.test`,
        password: 'OldPass123!',
      }).create()
      const signedIn = sameAccount ? owner : other
      const proof = await makeResetProof(owner)
      const session = new InertiaSession()
      const signInResponse = await session.login(signedIn.email, 'OldPass123!')
      assert.equal(signInResponse.status, 302)
      await db.assertHas('account_sessions', { user_id: signedIn.id })
      const inspect = await session.readProps<ProofPageProps>(proof.path)
      assert.equal(inspect.valid, true)
      assert.equal(inspect.user?.id, signedIn.id)
      await db.assertHas('password_reset_tokens', { hash: proof.hash })

      const done = await session.request(proof.path, { password, passwordConfirmation: password })
      assert.equal(done.status, 302)
      assert.include(done.headers.get('location')!, '/login')
      await db.assertMissing('password_reset_tokens', { hash: proof.hash })
      await db.assertMissing('account_sessions', { user_id: signedIn.id })
      const consumed = await session.readProps<ProofPageProps>(proof.path)
      assert.equal(consumed.valid, false)
      const dashboard = await session.request('/dashboard')
      assert.include(dashboard.headers.get('location')!, '/login')

      const ownerSignIn = await User.verifyCredentials(owner.email, password)
      assert.equal(ownerSignIn.id, owner.id)
      await assert.rejects(
        () => User.verifyCredentials(owner.email, 'OldPass123!'),
        authErrors.E_INVALID_CREDENTIALS
      )
      if (!sameAccount) {
        const otherSignIn = await User.verifyCredentials(other.email, 'OldPass123!')
        assert.equal(otherSignIn.id, other.id)
        await assert.rejects(
          () => User.verifyCredentials(other.email, password),
          authErrors.E_INVALID_CREDENTIALS
        )
      }

      const replay = await session.request(proof.path, {
        password: replayPassword,
        passwordConfirmation: replayPassword,
      })
      assert.equal(replay.status, 302)
      assert.equal(new URL(replay.headers.get('location')!, origin).pathname, '/forgot-password')
      const ownerAfterReplay = await User.verifyCredentials(owner.email, password)
      assert.equal(ownerAfterReplay.id, owner.id)
      await assert.rejects(
        () => User.verifyCredentials(owner.email, replayPassword),
        authErrors.E_INVALID_CREDENTIALS
      )
      if (!sameAccount) {
        const otherAfterReplay = await User.verifyCredentials(other.email, 'OldPass123!')
        assert.equal(otherAfterReplay.id, other.id)
        await assert.rejects(
          () => User.verifyCredentials(other.email, replayPassword),
          authErrors.E_INVALID_CREDENTIALS
        )
      }
    })
  }

  test('malformed and expired proofs render invalid without consuming unrelated proof', async ({
    assert,
    db,
  }) => {
    const owner = await UserFactory.merge({
      fullName: 'Proof Owner',
      email: 'expired@example.test',
      password: 'OldPass123!',
    }).create()
    const expired = await makeResetProof(owner, { expired: true })
    const session = new InertiaSession()
    const malformed = await session.readProps<ProofPageProps>('/reset-password/not-a-proof')
    assert.equal(malformed.valid, false)
    const expiredPage = await session.readProps<ProofPageProps>(expired.path)
    assert.equal(expiredPage.valid, false)
    await db.assertHas('password_reset_tokens', { hash: expired.hash })
  })

  test('signup and login remain guest-only for an authenticated browser', async ({ assert }) => {
    const user = await UserFactory.merge({
      fullName: 'Signed In',
      email: 'signed-in@example.test',
      password: 'OldPass123!',
    }).create()
    const session = new InertiaSession()
    const signInResponse = await session.login(user.email, 'OldPass123!')
    assert.equal(signInResponse.status, 302)
    for (const path of ['/signup', '/login']) {
      const response = await session.request(path)
      assert.equal(response.status, 302)
      assert.equal(new URL(response.headers.get('location')!, origin).pathname, '/')
    }
  })
})
