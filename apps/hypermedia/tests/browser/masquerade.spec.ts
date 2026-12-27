import { test } from '@japa/runner'
import limiter from '@adonisjs/limiter/services/main'
import database from '@adonisjs/lucid/services/db'
import { TransactionManager } from '@kevinjohn/adonisjs-account-kit/transaction'
import accessControl from '#config/access_control'
import { TeamFactory } from '#database/factories/team_factory'
import { UserFactory } from '#database/factories/user_factory'
import User from '#models/user'
import { masqueradeOperatorEmails } from '#config/operators'
import { setupAccountDatabase } from '#tests/helpers/account_database'

const password = 'MasqueradePass123!'
const modeChanged =
  'This page was out of date because masquerade started or ended, so your change was not saved. Reopen the page to try again.'

test.group('masquerade in the browser', (group) => {
  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    return async () => {
      masqueradeOperatorEmails.clear()
      await cleanup()
    }
  })

  test('a form rendered before masquerade starts in another tab is refused and explained', async ({
    visit,
    assert,
    db,
  }) => {
    masqueradeOperatorEmails.add('operator@example.test')
    const operator = await UserFactory.merge({ email: 'operator@example.test', password }).create()
    const customer = await UserFactory.merge({ email: 'customer@example.test', password }).create()
    const team = await new TransactionManager(database).run(async (trx) => {
      const created = await TeamFactory.client(trx).merge({ name: 'Rockets' }).create()
      await accessControl.memberships.createFirstMember({
        scopeId: created.id,
        userId: operator.id,
        trx,
      })
      await accessControl.memberships.grant({
        scopeId: created.id,
        userId: customer.id,
        role: 'editor',
        trx,
      })
      return created
    })

    const page = await visit('/login')
    await page.getByLabel('Email').fill('operator@example.test')
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('heading', { name: 'Your account' }).waitFor()
    await page.goto(`/teams/${team.id}`)
    await page.getByLabel('Team name').fill('Stale rename')

    const otherTab = await page.context().newPage()
    await otherTab.goto('/masquerade/accounts')
    await otherTab.getByLabel('Access').selectOption('edit')
    await otherTab.getByRole('button', { name: 'Act as customer@example.test' }).click()
    await otherTab
      .getByRole('region', { name: 'Masquerade mode active' })
      .getByText('Can edit', { exact: false })
      .waitFor()

    await page.getByRole('button', { name: 'Rename team' }).click()
    await page.getByText(modeChanged).waitFor()
    await page.getByRole('region', { name: 'Masquerade mode active' }).waitFor()
    assert.equal(new URL(page.url()).pathname, '/dashboard')
    await db.assertHas('teams', { id: team.id, name: 'Rockets' })

    // The reopened page carries the current context, so a deliberate resubmission succeeds.
    await page.goto(`/teams/${team.id}`)
    await page.getByLabel('Team name').fill('Comets')
    await page.getByRole('button', { name: 'Rename team' }).click()
    await page.getByRole('heading', { name: 'Comets' }).waitFor()
    await db.assertHas('teams', { id: team.id, name: 'Comets' })
  })

  test('an operator starts, sees the banner, and stops', async ({ visit }) => {
    masqueradeOperatorEmails.add('operator@example.test')
    await User.create({ email: 'operator@example.test', password })
    await User.create({ email: 'customer@example.test', password })

    const page = await visit('/login')
    await page.getByLabel('Email').fill('operator@example.test')
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('heading', { name: 'Your account' }).waitFor()

    await page.goto('/masquerade/accounts')
    await page.getByRole('button', { name: 'Act as customer@example.test' }).click()
    await page.getByText('Signed in as customer@example.test.', { exact: false }).waitFor()
    const bar = page.getByRole('region', { name: 'Masquerade mode active' })
    await bar.getByText('customer@example.test', { exact: false }).waitFor()
    await bar.getByText('View only', { exact: false }).waitFor()

    await bar.getByRole('button', { name: 'Exit masquerade' }).click()
    await page.waitForURL('**/masquerade/accounts')
    await page.getByRole('button', { name: 'Act as customer@example.test' }).waitFor()
    await page.goto('/dashboard')
    await page.getByText('Signed in as operator@example.test.', { exact: false }).waitFor()
    await page
      .getByRole('region', { name: 'Masquerade mode active' })
      .waitFor({ state: 'detached' })
  })

  test('an expired persisted mode hides acting-as controls and recovers through a fresh start', async ({
    visit,
    assert,
    db,
  }) => {
    masqueradeOperatorEmails.add('operator@example.test')
    await User.create({ email: 'operator@example.test', password })
    await User.create({ email: 'customer@example.test', password })
    await User.createMany(
      Array.from({ length: 55 }, (_, index) => ({ email: `zz${index}@example.test`, password }))
    )
    const page = await visit('/login')
    await page.getByLabel('Email').fill('operator@example.test')
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('heading', { name: 'Your account' }).waitFor()
    await page.goto('/masquerade/accounts')
    await page.getByRole('button', { name: 'Act as customer@example.test' }).waitFor()
    assert.equal(await page.getByRole('button', { name: /^Act as / }).count(), 50)
    await page.getByText('Showing up to 50 accounts, ordered by email.', { exact: false }).waitFor()
    const displayed = await page.getByRole('button', { name: /^Act as / }).allTextContents()
    const expected = [
      'customer@example.test',
      ...Array.from({ length: 55 }, (_, index) => `zz${index}@example.test`),
    ]
      .sort()
      .slice(0, 50)
      .map((email) => `Act as ${email}`)
    assert.deepEqual(
      displayed.map((text) => text.trim()),
      expected
    )
    await page.getByRole('button', { name: 'Act as customer@example.test' }).click()
    await page.getByText('Signed in as customer@example.test.', { exact: false }).waitFor()
    assert.equal(
      await database.from('masquerade_modes').update({
        started_at: '2019-12-31T23:00:00.000Z',
        expires_at: '2020-01-01T00:00:00.000Z',
      }),
      1
    )

    await page.goto('/masquerade/accounts')
    await page.getByRole('button', { name: 'Act as customer@example.test' }).waitFor()
    await page.getByRole('link', { name: 'Open their dashboard' }).waitFor({ state: 'hidden' })
    await page.getByText('You are acting as', { exact: false }).waitFor({ state: 'hidden' })

    // Status hides the expired mode, but its context token safely clears it before a new start.
    await page.getByRole('button', { name: 'Act as customer@example.test' }).click()
    await page.getByText('This page was out of date. Try again.', { exact: false }).waitFor()
    await db.assertHas('masquerade_modes', { state: 'idle', mode_id: null })
    await page.getByRole('button', { name: 'Act as customer@example.test' }).click()
    await page.waitForURL('**/dashboard')
    await page.goto('/masquerade/accounts')
    await page.getByText('You are acting as', { exact: false }).waitFor()
    await page.getByRole('button', { name: 'Stop masquerade' }).waitFor()
  })

  test('a restored workspace updates at its deadline and keeps the stop action', async ({
    visit,
  }) => {
    masqueradeOperatorEmails.add('operator@example.test')
    await User.create({ email: 'operator@example.test', password })
    await User.create({ email: 'customer@example.test', password })

    const page = await visit('/login')
    await page.getByLabel('Email').fill('operator@example.test')
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('heading', { name: 'Your account' }).waitFor()
    await page.goto('/masquerade/accounts')
    await page.getByRole('button', { name: 'Act as customer@example.test' }).click()
    await page.getByText('Signed in as customer@example.test.', { exact: false }).waitFor()

    await page.goto('/masquerade/accounts')
    await page.getByText('You are acting as', { exact: false }).waitFor()
    const deadline = Date.parse(
      (await page.locator('[data-masquerade-deadline]').getAttribute('data-masquerade-deadline'))!
    )
    await page.clock.install({ time: deadline - 3_000 })
    await page.reload()
    await page.getByText('You are acting as', { exact: false }).waitFor()
    const dispatchPageTransition = (type: 'pagehide' | 'pageshow') =>
      page.evaluate((eventType) => {
        const browser = globalThis as unknown as {
          dispatchEvent: (event: unknown) => boolean
          PageTransitionEvent: new (type: string, init: { persisted: boolean }) => unknown
        }
        browser.dispatchEvent(new browser.PageTransitionEvent(eventType, { persisted: true }))
      }, type)

    await dispatchPageTransition('pagehide')
    await page.clock.runFor(1_000)
    await dispatchPageTransition('pageshow')
    await page.getByText('You are acting as', { exact: false }).waitFor()

    await page.clock.runFor(2_001)
    await page
      .getByText('The persisted masquerade mode has expired for this page.', { exact: false })
      .waitFor()
    await page.getByRole('button', { name: 'Stop masquerade' }).waitFor()
    await page.getByRole('link', { name: 'Open their dashboard' }).waitFor({ state: 'hidden' })

    await page.clock.setFixedTime(deadline - 2_000)
    await page.reload()
    await page.getByText('You are acting as', { exact: false }).waitFor()
    await dispatchPageTransition('pagehide')
    await page.clock.setFixedTime(deadline + 1)
    await page.getByText('You are acting as', { exact: false }).waitFor()
    await dispatchPageTransition('pageshow')
    await page
      .getByText('The persisted masquerade mode has expired for this page.', { exact: false })
      .waitFor()
    await page.getByRole('button', { name: 'Stop masquerade' }).waitFor()
    await page.getByRole('link', { name: 'Open their dashboard' }).waitFor({ state: 'hidden' })
  })
})
