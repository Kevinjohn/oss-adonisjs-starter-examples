import { test } from '@japa/runner'
import { errors as authErrors } from '@adonisjs/auth'
import { errors as accountErrors } from '@kevinjohn/adonisjs-account-kit'
import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import { UserFactory } from '#database/factories/user_factory'
import User from '#models/user'
import { setupAccountDatabase } from '#tests/helpers/account_database'
import { InertiaSession } from '#tests/helpers/inertia_session'
import { clearMailbox, requireLinkSentTo } from '#tests/helpers/mailbox'

const currentPassword = 'OldPass123!'

type SettingsProps = {
  profile?: { fullName: string }
  user?: { id: number }
  valid?: boolean
  canRequestChange?: boolean
}

test.group('profile and email settings HTTP journey', (group) => {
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
    const browser = new InertiaSession()
    await browser.login(owner.email, currentPassword)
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
    const ownerBrowser = new InertiaSession()
    const otherBrowser = new InertiaSession()
    const ownerLogin = await ownerBrowser.login(owner.email, currentPassword)
    assert.equal(ownerLogin.status, 302)
    const otherLogin = await otherBrowser.login(other.email, currentPassword)
    assert.equal(otherLogin.status, 302)
    const read = await ownerBrowser.readProps<SettingsProps>('/settings/profile')
    assert.equal(read.profile?.fullName, 'Owner')
    const otherRead = await otherBrowser.readProps<SettingsProps>('/settings/profile')
    assert.equal(otherRead.profile?.fullName, 'Other')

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
    const first = new InertiaSession()
    const second = new InertiaSession()
    const unrelated = new InertiaSession()
    await first.login(owner.email, currentPassword)
    await second.login(owner.email, currentPassword)
    await unrelated.login(other.email, currentPassword)
    await db.assertHas('account_sessions', { user_id: other.id })
    const requested = await first.request('/settings/email', {
      email: 'new@example.test',
      currentPassword,
      userId: String(other.id),
    })
    assert.equal(requested.status, 302)
    const confirmationUrl = await requireLinkSentTo('new@example.test')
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
    const inspect = await unrelated.readProps<SettingsProps>(path)
    assert.equal(inspect.valid, true)
    assert.equal(inspect.user?.id, other.id)
    const reinspect = await unrelated.readProps<SettingsProps>(path)
    assert.equal(reinspect.valid, true)
    const completed = await unrelated.request(path, {})
    assert.equal(completed.status, 302)
    assert.include(completed.headers.get('location')!, '/login')
    await db.assertHas('users', { id: owner.id, email: 'new@example.test' })
    await db.assertMissing('account_sessions', { user_id: other.id })
    const confirmedSignIn = await User.verifyCredentials('new@example.test', currentPassword)
    assert.equal(confirmedSignIn.id, owner.id)
    await assert.rejects(
      () => User.verifyCredentials('owner@example.test', currentPassword),
      authErrors.E_INVALID_CREDENTIALS
    )
    const consumed = await unrelated.readProps<SettingsProps>(path)
    assert.equal(consumed.valid, false)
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
    const browser = new InertiaSession()
    await browser.login(owner.email, currentPassword)
    const duplicate = await browser.request('/settings/email', {
      email: 'other@example.test',
      currentPassword,
    })
    assert.equal(duplicate.status, 302)
    await db.assertHas('users', { id: owner.id, unverified_email: null })
    const result = await browser.readPage('/settings/email')
    assert.include(JSON.stringify(result), 'This address cannot be used.')
    assert.notInclude(JSON.stringify(result), 'already registered')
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
    const browser = new InertiaSession()
    await browser.login(owner.email, currentPassword)
    const page = await browser.readProps<SettingsProps>('/settings/email')
    assert.equal(page.canRequestChange, false)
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
    const browser = new InertiaSession()
    await browser.login(owner.email, currentPassword)
    const withoutProof = await browser.request('/settings/email', { email: 'new@example.test' })
    assert.equal(withoutProof.status, 302)
    await db.assertHas('users', { id: owner.id, unverified_email: null })
    const requested = await browser.request('/settings/email', {
      email: 'new@example.test',
      currentPassword,
    })
    assert.equal(requested.status, 302)
    const confirmationUrl = await requireLinkSentTo('new@example.test')
    await db.assertHas('users', { id: owner.id, unverified_email: 'new@example.test' })
    const proofPath = new URL(confirmationUrl).pathname
    const pendingProof = await browser.readProps<SettingsProps>(proofPath)
    assert.equal(pendingProof.valid, true)
    const noProof = await browser.request('/settings/email/cancel', { cancelCurrentPassword: '' })
    assert.equal(noProof.status, 302)
    await db.assertHas('users', { id: owner.id, unverified_email: 'new@example.test' })
    const canceled = await browser.request('/settings/email/cancel', {
      cancelCurrentPassword: currentPassword,
    })
    assert.equal(canceled.status, 302)
    await db.assertHas('users', { id: owner.id, unverified_email: null })
    const canceledProof = await browser.readProps<SettingsProps>(proofPath)
    assert.equal(canceledProof.valid, false)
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
    const browser = new InertiaSession()
    await browser.login(owner.email, currentPassword)
    await browser.request('/settings/email', { email: 'new@example.test', currentPassword })
    const confirmationUrl = await requireLinkSentTo('new@example.test')
    const unchanged = await browser.request('/settings/email', {
      email: 'owner@example.test',
      currentPassword,
    })
    assert.equal(unchanged.status, 302)
    await db.assertHas('users', { id: owner.id, unverified_email: 'new@example.test' })
    const settings = await browser.readPage('/settings/email')
    assert.include(JSON.stringify(settings), 'Enter a different address.')
    const pendingProof = await browser.readProps<SettingsProps>(new URL(confirmationUrl).pathname)
    assert.equal(pendingProof.valid, true)
  })
})
