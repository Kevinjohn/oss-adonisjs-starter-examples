import { test } from '@japa/runner'
import { errors as authErrors } from '@adonisjs/auth'
import { errors as accountErrors } from '@kevinjohn/adonisjs-account-kit'
import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import { UserFactory } from '#database/factories/user_factory'
import User from '#models/user'
import { setupAccountDatabase } from '#tests/helpers/account_database'
import { clearMailbox, linkSentTo } from '#tests/helpers/mailbox'

const origin = process.env.APP_URL!
const currentPassword = 'OldPass123!'

test.group('profile and email settings HTTP journey', (group) => {
  class BrowserSession {
    private cookies = new Map<string, string>()
    private version: string | undefined

    async request(path: string, form?: Record<string, string>) {
      const headers = new Headers({
        'cookie': [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; '),
        'x-inertia': 'true',
      })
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
      const page = await this.request('/login')
      this.version = ((await page.json()) as { version: string }).version
      const response = await this.request('/login', {
        email: user.email,
        password: currentPassword,
      })
      // A refused login also answers 302, back to the form; only the dashboard means signed in.
      if (!response.headers.get('location')?.endsWith('/dashboard'))
        throw new Error(`Login for ${user.email} did not sign in`)
      return response
    }

    async props(path: string) {
      const response = await this.request(path)
      return {
        status: response.status,
        props: (await response.json()) as {
          props: {
            profile?: { fullName: string }
            user?: { id: number }
            valid?: boolean
            canRequestChange?: boolean
          }
        },
      }
    }
  }

  group.each.setup(async () => {
    await clearMailbox()
    return setupAccountDatabase()
  })

  test('disabled account capability stays a server failure', async ({ assert, cleanup }) => {
    const owner = await UserFactory.merge({
      fullName: 'Owner',
      email: 'owner@example.test',
      password: currentPassword,
    }).create()
    const browser = new BrowserSession()
    await browser.login(owner)
    const original = Object.getOwnPropertyDescriptor(kit, 'emailPasswordManagement')
    Object.defineProperty(kit, 'emailPasswordManagement', {
      configurable: true,
      value: {
        requestEmailChange: async () => {
          throw new accountErrors.E_ACCOUNT_KIT_CAPABILITY_DISABLED()
        },
      },
    })
    cleanup(() => {
      if (original) Object.defineProperty(kit, 'emailPasswordManagement', original)
      else Reflect.deleteProperty(kit, 'emailPasswordManagement')
    })

    const response = await browser.request('/settings/email', {
      email: 'new@example.test',
      currentPassword,
    })
    assert.equal(response.status, 500)
    assert.isNull(response.headers.get('location'))
  })

  test('settings bind reads and profile writes to the signed-in owner', async ({ assert, db }) => {
    const owner = await UserFactory.merge({
      id: 1001,
      fullName: 'Owner',
      email: 'owner@example.test',
      password: currentPassword,
    }).create()
    const other = await UserFactory.merge({
      id: 1002,
      fullName: 'Other',
      email: 'other@example.test',
      password: currentPassword,
    }).create()
    const ownerBrowser = new BrowserSession()
    const otherBrowser = new BrowserSession()
    const ownerLogin = await ownerBrowser.login(owner)
    assert.equal(ownerLogin.status, 302)
    const otherLogin = await otherBrowser.login(other)
    assert.equal(otherLogin.status, 302)
    const read = await ownerBrowser.props('/settings/profile')
    assert.equal(read.status, 200)
    assert.equal(read.props.props.profile?.fullName, 'Owner')
    const otherRead = await otherBrowser.props('/settings/profile')
    assert.equal(otherRead.props.props.profile?.fullName, 'Other')

    const missingProof = await ownerBrowser.request('/settings/profile', {
      fullName: 'Changed',
      userId: String(other.id),
    })
    assert.equal(missingProof.status, 302)
    await db.assertHas('users', { id: owner.id, full_name: 'Owner' })
    const clearedName = await ownerBrowser.request('/settings/profile', {
      fullName: ' ',
      currentPassword,
    })
    assert.equal(clearedName.status, 302)
    await db.assertHas('users', { id: owner.id, full_name: null })
    const wrongPassword = await ownerBrowser.request('/settings/profile', {
      fullName: 'Changed',
      currentPassword: 'WrongPass123!',
    })
    assert.equal(wrongPassword.status, 302)
    await db.assertHas('users', { id: owner.id, full_name: null })
    const saved = await ownerBrowser.request('/settings/profile', {
      fullName: 'Changed',
      currentPassword,
      userId: String(other.id),
    })
    assert.equal(saved.status, 302)
    await db.assertHas('users', { id: owner.id, full_name: 'Changed' })
    await db.assertHas('users', { id: other.id, full_name: 'Other' })
  })

  test('email request stays pending, confirmation consumes once, and old sessions end', async ({
    assert,
    db,
  }) => {
    const owner = await UserFactory.merge({
      id: 2001,
      fullName: 'Owner',
      email: 'owner@example.test',
      password: currentPassword,
    }).create()
    const other = await UserFactory.merge({
      id: 2002,
      fullName: 'Other',
      email: 'other@example.test',
      password: currentPassword,
    }).create()
    const first = new BrowserSession()
    const second = new BrowserSession()
    const unrelated = new BrowserSession()
    await first.login(owner)
    await second.login(owner)
    await unrelated.login(other)
    const requested = await first.request('/settings/email', {
      email: 'new@example.test',
      currentPassword,
      userId: String(other.id),
    })
    assert.equal(requested.status, 302)
    const confirmationUrl = await linkSentTo('new@example.test')
    assert.isTrue(Boolean(confirmationUrl))
    await db.assertHas('users', {
      id: owner.id,
      email: 'owner@example.test',
      unverified_email: 'new@example.test',
    })
    const pendingSignIn = await User.verifyCredentials('owner@example.test', currentPassword)
    assert.equal(pendingSignIn.id, owner.id)
    await assert.rejects(
      () => User.verifyCredentials('new@example.test', currentPassword),
      authErrors.E_INVALID_CREDENTIALS
    )
    await db.assertHas('users', { id: other.id, email: 'other@example.test' })
    const path = new URL(confirmationUrl).pathname
    const inspect = await unrelated.props(path)
    assert.equal(inspect.status, 200)
    assert.equal(inspect.props.props.valid, true)
    assert.equal(inspect.props.props.user?.id, other.id)
    const reinspect = await unrelated.props(path)
    assert.equal(reinspect.props.props.valid, true)
    const completed = await unrelated.request(path, {})
    assert.equal(completed.status, 302)
    assert.include(completed.headers.get('location')!, '/login')
    await db.assertHas('users', { id: owner.id, email: 'new@example.test' })
    const confirmedSignIn = await User.verifyCredentials('new@example.test', currentPassword)
    assert.equal(confirmedSignIn.id, owner.id)
    await assert.rejects(
      () => User.verifyCredentials('owner@example.test', currentPassword),
      authErrors.E_INVALID_CREDENTIALS
    )
    const consumed = await unrelated.props(path)
    assert.equal(consumed.props.props.valid, false)
    const replay = await unrelated.request(path, {})
    assert.equal(replay.status, 302)
    await db.assertHas('users', { id: owner.id, email: 'new@example.test' })
    for (const browser of [first, second, unrelated]) {
      const dashboard = await browser.request('/dashboard')
      assert.include(dashboard.headers.get('location')!, '/login')
    }
  })

  test('duplicate target is refused with generic copy', async ({ assert, db }) => {
    const owner = await UserFactory.merge({
      id: 3001,
      fullName: 'Owner',
      email: 'owner@example.test',
      password: currentPassword,
    }).create()
    await UserFactory.merge({
      id: 3002,
      fullName: 'Other',
      email: 'other@example.test',
      password: currentPassword,
    }).create()
    const browser = new BrowserSession()
    await browser.login(owner)
    const duplicate = await browser.request('/settings/email', {
      email: 'other@example.test',
      currentPassword,
    })
    assert.equal(duplicate.status, 302)
    await db.assertHas('users', { id: owner.id, unverified_email: null })
    const result = await browser.props('/settings/email')
    assert.include(JSON.stringify(result.props), 'This address cannot be used.')
    assert.notInclude(JSON.stringify(result.props), 'already registered')
  })

  test('an unconfirmed account must verify its current address before requesting a change', async ({
    assert,
    db,
  }) => {
    const owner = await UserFactory.merge({
      id: 3501,
      fullName: 'Owner',
      email: 'owner@example.test',
      unverifiedEmail: 'owner@example.test',
      password: currentPassword,
    }).create()
    const browser = new BrowserSession()
    await browser.login(owner)
    const page = await browser.props('/settings/email')
    assert.equal(page.props.props.canRequestChange, false)
    const response = await browser.request('/settings/email', {
      email: 'new@example.test',
      currentPassword,
    })
    assert.equal(response.status, 302)
    await db.assertHas('users', {
      id: owner.id,
      email: 'owner@example.test',
      unverified_email: 'owner@example.test',
    })
    await db.assertMissing('email_verification_tokens', { tokenable_id: owner.id })
  })

  test('owner can cancel pending address with fresh proof and invalidate its link', async ({
    assert,
    db,
  }) => {
    const owner = await UserFactory.merge({
      id: 4001,
      fullName: 'Owner',
      email: 'owner@example.test',
      password: currentPassword,
    }).create()
    const browser = new BrowserSession()
    await browser.login(owner)
    const withoutProof = await browser.request('/settings/email', { email: 'new@example.test' })
    assert.equal(withoutProof.status, 302)
    await db.assertHas('users', { id: owner.id, unverified_email: null })
    const requested = await browser.request('/settings/email', {
      email: 'new@example.test',
      currentPassword,
    })
    assert.equal(requested.status, 302)
    const confirmationUrl = await linkSentTo('new@example.test')
    await db.assertHas('users', { id: owner.id, unverified_email: 'new@example.test' })
    const proofPath = new URL(confirmationUrl).pathname
    const pendingProof = await browser.props(proofPath)
    assert.equal(pendingProof.props.props.valid, true)
    const noProof = await browser.request('/settings/email/cancel', { cancelCurrentPassword: '' })
    assert.equal(noProof.status, 302)
    await db.assertHas('users', { id: owner.id, unverified_email: 'new@example.test' })
    const canceled = await browser.request('/settings/email/cancel', {
      cancelCurrentPassword: currentPassword,
    })
    assert.equal(canceled.status, 302)
    await db.assertHas('users', { id: owner.id, unverified_email: null })
    const canceledProof = await browser.props(proofPath)
    assert.equal(canceledProof.props.props.valid, false)
  })

  test('requesting the confirmed address does not silently cancel a pending change', async ({
    assert,
    db,
  }) => {
    const owner = await UserFactory.merge({
      id: 4501,
      fullName: 'Owner',
      email: 'owner@example.test',
      password: currentPassword,
    }).create()
    const browser = new BrowserSession()
    await browser.login(owner)
    await browser.request('/settings/email', { email: 'new@example.test', currentPassword })
    const confirmationUrl = await linkSentTo('new@example.test')
    const unchanged = await browser.request('/settings/email', {
      email: 'owner@example.test',
      currentPassword,
    })
    assert.equal(unchanged.status, 302)
    await db.assertHas('users', { id: owner.id, unverified_email: 'new@example.test' })
    const settings = await browser.props('/settings/email')
    assert.include(JSON.stringify(settings.props), 'Enter a different address.')
    const pendingProof = await browser.props(new URL(confirmationUrl).pathname)
    assert.equal(pendingProof.props.props.valid, true)
  })
})
