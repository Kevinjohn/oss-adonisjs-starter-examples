import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import limiter from '@adonisjs/limiter/services/main'
import { UserFactory } from '#database/factories/user_factory'
import type User from '#models/user'
import { masqueradeOperatorEmails } from '#config/operators'
import { setupAccountDatabase } from '#tests/helpers/account_database'
import { InertiaSession } from '#tests/helpers/inertia_session'

const password = 'MasqueradePass123!'

type AccountsProps = {
  canMasquerade: boolean
  masquerade?: { isMasquerading: boolean }
  mode: { isMasquerading: boolean; contextToken: string }
  accounts: { id: number; email: string }[]
  outcome: { type: string; message: string } | null
}
type AppProps = {
  canMasquerade: boolean
  user?: { email: string }
  masquerade?: { isMasquerading: boolean; targetId: string }
}

test.group('masquerade', (group) => {
  async function createAccounts() {
    masqueradeOperatorEmails.add('operator@example.test')
    masqueradeOperatorEmails.add('second-operator@example.test')
    return {
      operator: await UserFactory.merge({ email: 'operator@example.test', password }).create(),
      // A changed password gives the customer a credential revision the operator's session lacks.
      customer: await UserFactory.merge({
        email: 'customer@example.test',
        password,
        credentialsChangedAt: DateTime.now().minus({ days: 1 }),
      }).create(),
      secondOperator: await UserFactory.merge({
        email: 'second-operator@example.test',
        password,
      }).create(),
    }
  }

  /** Opens the operator page and submits its start form for one account. */
  async function start(session: InertiaSession, target: User) {
    const page = await session.readProps<AccountsProps>('/masquerade/accounts')
    return session.request('/masquerade/start', {
      _masqueradeContext: page.mode.contextToken,
      targetId: String(target.id),
      access: 'view',
    })
  }

  group.each.setup(async () => {
    const originalOperators = [...masqueradeOperatorEmails]
    masqueradeOperatorEmails.clear()
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    return async () => {
      masqueradeOperatorEmails.clear()
      for (const email of originalOperators) masqueradeOperatorEmails.add(email)
      await cleanup()
    }
  })

  test('an operator acts as a customer, cannot change their password, then stops', async ({
    assert,
    db,
  }) => {
    const { operator, customer } = await createAccounts()
    const operatorPasswordHash = operator.password
    const customerPasswordHash = customer.password
    const session = new InertiaSession()
    await session.login(operator.email, password)
    const native = await session.readProps<AppProps>('/dashboard')
    assert.isTrue(native.canMasquerade)

    const started = await start(session, customer)
    assert.equal(started.headers.get('location'), '/dashboard')
    const actingResponse = await session.request('/dashboard')
    assert.equal(actingResponse.status, 200)
    // A successful Inertia dashboard response carries the page props and history directive.
    const { clearHistory: clearActingHistory, props: acting } = (await actingResponse.json()) as {
      clearHistory?: boolean
      props: AppProps
    }
    assert.isTrue(clearActingHistory)
    assert.isTrue(acting.canMasquerade)
    assert.equal(acting.user?.email, 'customer@example.test')
    assert.deepInclude(acting.masquerade, { isMasquerading: true, targetId: String(customer.id) })
    const chooser = await session.readProps<AccountsProps>('/masquerade/accounts')
    assert.isTrue(chooser.masquerade?.isMasquerading)

    const refused = await session.request('/settings/password', {
      currentPassword: password,
      password: 'ChangedPass123!',
      passwordConfirmation: 'ChangedPass123!',
    })
    assert.equal(refused.status, 403)
    assert.deepEqual(await refused.json(), {
      errors: [
        {
          code: 'E_MASQUERADE_ACTION_BLOCKED',
          message: 'Action is blocked while masquerading',
          blockedBy: 'sensitive',
        },
      ],
    })
    // Authenticated proof flows must not bypass the same raw-account blocker.
    const proof = await session.request('/reset-password/unused-token')
    assert.equal(proof.status, 403)
    assert.deepInclude((await proof.json()) as object, {
      errors: [
        {
          code: 'E_MASQUERADE_ACTION_BLOCKED',
          message: 'Action is blocked while masquerading',
          blockedBy: 'sensitive',
        },
      ],
    })
    await db.assertHas('users', { id: customer.id, password: customerPasswordHash })
    await db.assertHas('users', { id: operator.id, password: operatorPasswordHash })

    const page = await session.readProps<AccountsProps>('/masquerade/accounts')
    const stopped = await session.request('/masquerade/stop', {
      _masqueradeContext: page.mode.contextToken,
    })
    assert.equal(stopped.headers.get('location'), '/masquerade/accounts')
    const restoredResponse = await session.request('/dashboard')
    assert.equal(restoredResponse.status, 200)
    // The response above is the successful Inertia dashboard page after stopping the mode.
    const { clearHistory: clearRestoredHistory, props: restored } =
      (await restoredResponse.json()) as {
        clearHistory?: boolean
        props: AppProps
      }
    assert.isTrue(clearRestoredHistory)
    assert.equal(restored.user?.email, 'operator@example.test')
    assert.isFalse(restored.masquerade?.isMasquerading)
  })

  test('an account can change its password while idle', async ({ assert, db }) => {
    const { operator } = await createAccounts()
    const session = new InertiaSession()
    await session.login(operator.email, password)

    const changed = await session.request('/settings/password', {
      currentPassword: password,
      password: 'ChangedPass123!',
      passwordConfirmation: 'ChangedPass123!',
    })
    assert.equal(changed.headers.get('location'), '/settings/password')
    await db.assertMissing('users', { id: operator.id, password: operator.password })
  })

  test('an operator can log out while masquerading', async ({ assert }) => {
    const { operator, customer } = await createAccounts()
    const session = new InertiaSession()
    await session.login(operator.email, password)
    await start(session, customer)

    const loggedOut = await session.request('/logout', {})
    assert.equal(loggedOut.headers.get('location'), '/login')
    const after = await session.request('/dashboard')
    assert.equal(after.headers.get('location'), '/login')
  })

  test('an account that is not an operator cannot start', async ({ assert, db }) => {
    const { customer, operator } = await createAccounts()
    const session = new InertiaSession()
    await session.login(customer.email, password)

    const page = await session.readProps<AccountsProps>('/masquerade/accounts')
    assert.isFalse(page.canMasquerade)
    const refused = await session.request('/masquerade/start', {
      _masqueradeContext: page.mode.contextToken,
      targetId: String(operator.id),
    })
    assert.equal(refused.headers.get('location'), '/masquerade/accounts')
    const after = await session.readProps<AccountsProps>('/masquerade/accounts')
    assert.deepEqual(after.outcome, { type: 'error', message: 'You cannot act as that account.' })
    await db.assertMissing('masquerade_modes', { state: 'active' })
    const dashboard = await session.readProps<AppProps>('/dashboard')
    assert.equal(dashboard.user?.email, customer.email)
  })

  test('an unconfirmed account with an operator address cannot list accounts', async ({
    assert,
  }) => {
    await createAccounts()
    // Someone signed up with an operator address before its owner did.
    masqueradeOperatorEmails.add('claimed@example.test')
    await UserFactory.merge({
      email: 'claimed@example.test',
      password,
      unverifiedEmail: 'claimed@example.test',
    }).create()
    const session = new InertiaSession()
    await session.login('claimed@example.test', password)

    const refused = await session.request('/masquerade/accounts')
    assert.equal(refused.headers.get('location'), '/dashboard')
    assert.notInclude(await refused.text(), 'customer@example.test')
    const dashboard = await session.readProps<AppProps>('/dashboard')
    assert.isFalse(dashboard.canMasquerade)
  })

  test('an operator cannot act as another operator', async ({ assert }) => {
    const { operator, secondOperator } = await createAccounts()
    const session = new InertiaSession()
    await session.login(operator.email, password)

    const page = await session.readProps<AccountsProps>('/masquerade/accounts')
    assert.notInclude(
      page.accounts.map((account) => account.email),
      secondOperator.email
    )
    await start(session, secondOperator)
    const after = await session.readProps<AccountsProps>('/masquerade/accounts')
    assert.deepEqual(after.outcome, { type: 'error', message: 'You cannot act as that account.' })
    const dashboard = await session.readProps<AppProps>('/dashboard')
    assert.equal(dashboard.user?.email, operator.email)
  })

  test('start and stop have separate request budgets for the operator', async ({ assert, db }) => {
    const { operator, secondOperator } = await createAccounts()
    const session = new InertiaSession()
    await session.login(operator.email, password)
    const { mode } = await session.readProps<AccountsProps>('/masquerade/accounts')
    const form = {
      _masqueradeContext: mode.contextToken,
      targetId: String(secondOperator.id),
      access: 'view',
    }

    for (let attempt = 0; attempt < 10; attempt++) {
      const refused = await session.request('/masquerade/start', form)
      assert.equal(refused.headers.get('location'), '/masquerade/accounts')
    }
    const throttled = await session.request('/masquerade/start', form)
    assert.equal(throttled.status, 429)

    const stopped = await session.request('/masquerade/stop', {
      _masqueradeContext: mode.contextToken,
    })
    assert.equal(stopped.headers.get('location'), '/masquerade/accounts')
    await db.assertMissing('masquerade_modes', { state: 'active' })
  })

  test('an operator cannot choose or start masquerade as a soft-delete admin', async ({
    assert,
    db,
  }) => {
    const { operator } = await createAccounts()
    const admin = await UserFactory.merge({
      email: 'deleted-admin@example.test',
      password,
      isSoftDeleteAdmin: true,
    }).create()
    const session = new InertiaSession()
    await session.login(operator.email, password)

    const page = await session.readProps<AccountsProps>('/masquerade/accounts')
    assert.notInclude(
      page.accounts.map((account) => account.email),
      admin.email
    )
    const refused = await session.request('/masquerade/start', {
      _masqueradeContext: page.mode.contextToken,
      targetId: String(admin.id),
      access: 'view',
    })
    assert.equal(refused.status, 302)
    await db.assertMissing('masquerade_modes', { state: 'active' })
    const after = await session.readProps<AppProps>('/dashboard')
    assert.equal(after.user?.email, operator.email)
    assert.isFalse(after.masquerade?.isMasquerading)
  })
})
