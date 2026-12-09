import { createHash, randomBytes } from 'node:crypto'
import { test } from '@japa/runner'
import { errors as authErrors } from '@adonisjs/auth'
import database from '@adonisjs/lucid/services/db'
import { UserFactory } from '#database/factories/user_factory'
import User from '#models/user'
import { setupAccountDatabase } from '#tests/helpers/account_database'

const password = 'ReplacementPass123!'
const replayPassword = 'SecondReplacement123!'
const origin = process.env.APP_URL!

test.group('reset proof HTTP journey', (group) => {
  class HttpSession {
    private cookies = new Map<string, string>()
    private version: string | undefined

    async request(path: string, form?: Record<string, string>) {
      const headers = new Headers({
        cookie: [...this.cookies].map(([key, value]) => `${key}=${value}`).join('; '),
      })
      headers.set('x-inertia', 'true')
      if (this.version) headers.set('x-inertia-version', this.version)
      if (form) {
        headers.set('content-type', 'application/x-www-form-urlencoded')
        headers.set('x-xsrf-token', decodeURIComponent(this.cookies.get('XSRF-TOKEN') ?? ''))
        headers.set('referer', new URL(path, origin).href)
      }
      const response = await fetch(new URL(path, origin), {
        method: form ? 'POST' : 'GET',
        headers,
        body: form ? new URLSearchParams(form) : undefined,
        redirect: 'manual',
      })
      for (const cookie of response.headers.getSetCookie()) {
        const [name, value] = cookie.split(';')[0].split('=', 2)
        if (name) this.cookies.set(name, value ?? '')
      }
      return response
    }

    async login(user: User) {
      const loginPage = await this.request('/login')
      this.version = ((await loginPage.json()) as { version: string }).version
      const response = await this.request('/login', { email: user.email, password: 'OldPass123!' })
      // A refused login also answers 302, back to the form; only the dashboard means signed in.
      if (!response.headers.get('location')?.endsWith('/dashboard'))
        throw new Error(`Login for ${user.email} did not sign in`)
      return response
    }
  }

  async function proofFor(user: User, expired = false) {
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

  async function page(session: HttpSession, path: string) {
    const response = await session.request(path)
    const body = (await response.json()) as { props: { valid: boolean; user?: { id: number } } }
    return { status: response.status, body }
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
    const proof = await proofFor(owner)
    const session = new HttpSession()
    const firstInspection = await page(session, proof.path)
    assert.equal(firstInspection.body.props.valid, true)
    const secondInspection = await page(session, proof.path)
    assert.equal(secondInspection.body.props.valid, true)
    await db.assertHas('password_reset_tokens', { hash: proof.hash })

    const done = await session.request(proof.path, { password, passwordConfirmation: password })
    assert.equal(done.status, 302)
    assert.include(done.headers.get('location')!, '/login')
    await db.assertMissing('password_reset_tokens', { hash: proof.hash })
    const consumed = await page(session, proof.path)
    assert.equal(consumed.body.props.valid, false)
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
      const proof = await proofFor(owner)
      const session = new HttpSession()
      const signInResponse = await session.login(signedIn)
      assert.equal(signInResponse.status, 302)
      const inspect = await page(session, proof.path)
      assert.equal(inspect.status, 200)
      assert.equal(inspect.body.props.valid, true)
      assert.equal(inspect.body.props.user?.id, signedIn.id)
      await db.assertHas('password_reset_tokens', { hash: proof.hash })

      const done = await session.request(proof.path, { password, passwordConfirmation: password })
      assert.equal(done.status, 302)
      assert.include(done.headers.get('location')!, '/login')
      await db.assertMissing('password_reset_tokens', { hash: proof.hash })
      const consumed = await page(session, proof.path)
      assert.equal(consumed.body.props.valid, false)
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
    const expired = await proofFor(owner, true)
    const session = new HttpSession()
    const malformed = await page(session, '/reset-password/not-a-proof')
    assert.equal(malformed.body.props.valid, false)
    const expiredPage = await page(session, expired.path)
    assert.equal(expiredPage.body.props.valid, false)
    await db.assertHas('password_reset_tokens', { hash: expired.hash })
  })

  test('signup and login remain guest-only for an authenticated browser', async ({ assert }) => {
    const user = await UserFactory.merge({
      fullName: 'Signed In',
      email: 'signed-in@example.test',
      password: 'OldPass123!',
    }).create()
    const session = new HttpSession()
    const signInResponse = await session.login(user)
    assert.equal(signInResponse.status, 302)
    for (const path of ['/signup', '/login']) {
      const response = await session.request(path)
      assert.equal(response.status, 302)
      assert.equal(new URL(response.headers.get('location')!, origin).pathname, '/')
    }
  })
})
