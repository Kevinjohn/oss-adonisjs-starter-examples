import { test } from '@japa/runner'
import limiter from '@adonisjs/limiter/services/main'
import { UserFactory } from '#database/factories/user_factory'
import { masqueradeOperatorEmails } from '#config/operators'
import { setupAccountDatabase } from '#tests/helpers/account_database'

const origin = process.env.APP_URL!
const password = 'MasqueradeBoundary123!'

test.group('masquerade write boundaries across live browser contexts', (group) => {
  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    return async () => {
      masqueradeOperatorEmails.clear()
      await cleanup()
    }
  })

  test('keeps view mode read-only, scopes edit mode to the target, and clears protected history', async ({
    browser,
    assert,
    db,
  }) => {
    const operator = await UserFactory.merge({ email: 'operator@example.test', password }).create()
    const target = await UserFactory.merge({ email: 'target@example.test', password }).create()
    masqueradeOperatorEmails.add(operator.email)

    const operatorContext = await browser.newContext({ baseURL: origin })
    const targetContext = await browser.newContext({ baseURL: origin })
    try {
      const operatorPage = await operatorContext.visit('/login')
      await operatorPage.getByLabel('Email').fill(operator.email)
      await operatorPage.getByLabel('Password', { exact: true }).fill(password)
      await operatorPage.getByRole('button', { name: 'Sign in' }).click()
      await operatorPage.getByRole('heading', { name: 'Your dashboard is ready' }).waitFor()

      const targetPage = await targetContext.visit('/login')
      await targetPage.getByLabel('Email').fill(target.email)
      await targetPage.getByLabel('Password', { exact: true }).fill(password)
      await targetPage.getByRole('button', { name: 'Sign in' }).click()
      await targetPage.getByRole('heading', { name: 'Your dashboard is ready' }).waitFor()
      await targetPage.getByRole('link', { name: 'Teams' }).click()
      await targetPage.getByLabel('Team name').fill('Target private team')
      await targetPage.getByRole('button', { name: 'Create team' }).click()
      await targetPage.getByRole('heading', { name: 'Target private team' }).waitFor()
      const teamPath = new URL(targetPage.url()).pathname
      const teamId = Number(teamPath.split('/').at(-1))

      await operatorPage.goto('/masquerade/accounts')
      await operatorPage.getByLabel('Access').selectOption('view')
      await operatorPage.getByRole('button', { name: 'Act as target@example.test' }).click()
      const viewBanner = operatorPage
        .getByRole('status')
        .filter({ hasText: 'You are viewing as account' })
      await viewBanner.getByText('Access: View only.', { exact: false }).waitFor()
      await operatorPage.goto(teamPath)
      await operatorPage.getByRole('heading', { name: 'Target private team' }).waitFor()

      const cookies = await operatorContext.cookies(origin)
      const csrf = cookies.find((cookie) => cookie.name === 'XSRF-TOKEN')
      assert.exists(csrf)
      const policyHeaders = (path: string) => ({
        'accept': 'application/json',
        'x-xsrf-token': decodeURIComponent(csrf!.value),
        'referer': new URL(path, origin).href,
      })
      const assertRefused = async (
        response: Awaited<ReturnType<typeof operatorContext.request.post>>,
        blockedBy: string
      ) => {
        assert.equal(response.status(), 403)
        const payload = (await response.json()) as {
          errors: Array<{ code: string; blockedBy?: string }>
        }
        assert.equal(payload.errors[0]?.code, 'E_MASQUERADE_ACTION_BLOCKED')
        assert.equal(payload.errors[0]?.blockedBy, blockedBy)
      }
      const sensitiveWrites = [
        ['/settings/profile', { fullName: 'Forbidden profile', currentPassword: password }],
        [
          '/settings/password',
          {
            currentPassword: password,
            password: 'ChangedPass456!',
            passwordConfirmation: 'ChangedPass456!',
          },
        ],
        ['/settings/email', { email: 'changed@example.test', currentPassword: password }],
        ['/settings/email/cancel', { cancelCurrentPassword: password }],
        ['/settings/secure-note/confirm', { body: 'Blocked note', password }],
        ['/settings/secure-note', { confirmationId: '00000000-0000-0000-0000-000000000001' }],
        ['/teams', { name: 'Blocked team' }],
        [`${teamPath}/invitations`, { email: 'blocked@example.test', role: 'viewer' }],
        ['/account/delete', {}],
      ] as const
      const assertSensitiveWritesBlocked = async () => {
        for (const [path, fields] of sensitiveWrites) {
          const response = await operatorContext.request.post(path, {
            maxRedirects: 0,
            form: fields,
            headers: policyHeaders(path),
          })
          await assertRefused(response, 'sensitive')
        }
      }

      // The page carries the context token it was rendered with; the mode check comes after it.
      const viewContext = await operatorPage
        .locator('input[name="_masqueradeContext"]')
        .first()
        .inputValue()
      const viewRename = await operatorContext.request.post(teamPath, {
        maxRedirects: 0,
        form: { name: 'Forbidden view rename', _masqueradeContext: viewContext },
        headers: policyHeaders(teamPath),
      })
      await assertRefused(viewRename, 'view_only')
      await assertSensitiveWritesBlocked()
      await db.assertHas('users', { id: target.id, full_name: null, deleted_at: null })
      await db.assertHas('users', { id: operator.id, full_name: null, deleted_at: null })
      await db.assertHas('teams', { id: teamId, name: 'Target private team' })

      await operatorPage.goto('/masquerade/accounts')
      await operatorPage.getByRole('button', { name: 'Stop masquerade' }).click()
      await operatorPage.getByText('Masquerade stopped.', { exact: false }).waitFor()

      await operatorPage.goto('/masquerade/accounts')
      await operatorPage.getByLabel('Access').selectOption('edit')
      await operatorPage.getByRole('button', { name: 'Act as target@example.test' }).click()
      await operatorPage
        .getByRole('status')
        .filter({ hasText: 'You are viewing as account' })
        .getByText('Access: Can edit.', { exact: false })
        .waitFor()
      await operatorPage.goto(teamPath)
      await operatorPage.getByLabel('Team name').fill('Target renamed team')
      await operatorPage.getByRole('button', { name: 'Rename team' }).click()
      await operatorPage.getByRole('heading', { name: 'Target renamed team' }).waitFor()

      await assertSensitiveWritesBlocked()
      await db.assertHas('users', {
        id: target.id,
        full_name: null,
        email: 'target@example.test',
        unverified_email: null,
        deleted_at: null,
      })
      await db.assertHas('users', { id: operator.id, full_name: null, deleted_at: null })
      await db.assertHas('teams', { id: teamId, name: 'Target renamed team' })
      await db.assertEmpty('secure_notes')
      await db.assertEmpty('pending_secure_notes')
      await db.assertEmpty('password_confirmations')
      await db.assertEmpty('account_invitations')

      await targetPage.reload()
      await targetPage.getByRole('heading', { name: 'Target renamed team' }).waitFor()

      const replayTab = await operatorContext.newPage()
      await replayTab.goto(teamPath)
      await replayTab.getByRole('heading', { name: 'Target renamed team' }).waitFor()
      await replayTab.goto('/dashboard')
      await replayTab.getByRole('heading', { name: 'Your dashboard is ready' }).waitFor()

      await operatorPage.goto('/masquerade/accounts')
      await operatorPage.getByRole('button', { name: 'Stop masquerade' }).click()
      await operatorPage.getByText('Masquerade stopped.', { exact: false }).waitFor()

      await replayTab.goBack()
      const replayTeamAfterBack = await replayTab
        .getByText('Target renamed team', { exact: true })
        .count()
      assert.equal(replayTeamAfterBack, 0)
      await replayTab.goForward()
      const replayTeamAfterForward = await replayTab
        .getByText('Target renamed team', { exact: true })
        .count()
      assert.equal(replayTeamAfterForward, 0)

      const operatorOnlyRead = await operatorPage.goto(teamPath)
      assert.equal(operatorOnlyRead?.status(), 403)
      await operatorPage.goto('/masquerade/accounts')
      await operatorPage
        .getByText('Signed in as operator@example.test.', { exact: false })
        .waitFor()
      await operatorPage.goto('/dashboard')
      await operatorPage.getByRole('heading', { name: 'Your dashboard is ready' }).waitFor()
    } finally {
      await targetContext.close()
      await operatorContext.close()
    }
  })
})
