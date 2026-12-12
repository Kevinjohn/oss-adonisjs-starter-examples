import { test } from '@japa/runner'
import ace from '@adonisjs/core/services/ace'
import database from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { TransactionManager } from '@kevinjohn/adonisjs-account-kit/transaction'
import auditLog from '@kevinjohn/adonisjs-audit-log/services/main'
import type { AuditEventRecord } from '@kevinjohn/adonisjs-audit-log/types'
import accessControl from '#config/access_control'
import { masqueradeOperatorEmails } from '#config/operators'
import Team from '#models/team'
import User from '#models/user'
import { setupAccountDatabase } from '../helpers/account_database.js'
import { InertiaSession } from '../helpers/inertia_session.js'

const password = 'AuditLogPass123!'

type AccountsProps = { mode: { contextToken: string } }
type TeamProps = { masquerade: { contextToken: string } }
type SecureNoteProps = { pending: { confirmationId: string } | null }

test.group('audit log suite integration', (group) => {
  group.each.setup(async () => {
    const cleanup = await setupAccountDatabase()
    await limiter.clear(['memory'])
    return async () => {
      masqueradeOperatorEmails.clear()
      await cleanup()
    }
  })

  test('records access-control, account-kit, password-confirmation, and masquerade events and streams NDJSON export', async ({
    assert,
  }) => {
    masqueradeOperatorEmails.add('audit-operator@example.test')
    const operator = await User.create({ email: 'audit-operator@example.test', password })
    const owner = await User.create({ email: 'audit-owner@example.test', password })
    const editor = await User.create({ email: 'audit-editor@example.test', password })

    // 1. Access Control transactional membership events.
    const team = await new TransactionManager(database).run(async (trx) => {
      const created = await Team.create({ name: 'Apollo' }, { client: trx })
      await accessControl.memberships.createFirstMember({
        scopeId: created.id,
        userId: owner.id,
        trx,
      })
      await accessControl.memberships.grant({
        scopeId: created.id,
        userId: editor.id,
        role: 'editor',
        trx,
      })
      return created
    })

    // 2. Account Kit credential change + Password Confirmation spent event.
    const ownerSession = new InertiaSession()
    await ownerSession.login(owner.email, password)

    const confirmed = await ownerSession.request('/settings/secure-note/confirm', {
      body: 'Audit-protected note',
      password,
    })
    assert.equal(confirmed.status, 302)

    const noteProps = await ownerSession.props<SecureNoteProps>('/settings/secure-note')
    const confirmationId = noteProps.pending?.confirmationId
    assert.isString(confirmationId)
    const saved = await ownerSession.request('/settings/secure-note', {
      confirmationId: confirmationId!,
    })
    assert.equal(saved.status, 302)

    const nextPassword = 'AuditLogPass456!'
    const changed = await ownerSession.request('/settings/password', {
      currentPassword: password,
      password: nextPassword,
      passwordConfirmation: nextPassword,
    })
    assert.equal(changed.status, 302)

    // 3. Masquerade edit-mode team rename -> dual-identity audit record.
    const operatorSession = new InertiaSession()
    await operatorSession.login(operator.email, password)
    const accountsPage = await operatorSession.props<AccountsProps>('/masquerade/accounts')
    const started = await operatorSession.request('/masquerade/start', {
      _masqueradeContext: accountsPage.mode.contextToken,
      targetId: String(editor.id),
      access: 'edit',
    })
    assert.equal(started.headers.get('location'), '/dashboard')

    const teamPageProps = await operatorSession.props<TeamProps>(`/teams/${team.id}`)
    const renamed = await operatorSession.request(`/teams/${team.id}`, {
      name: 'Gemini',
      _masqueradeContext: teamPageProps.masquerade.contextToken,
    })
    assert.equal(renamed.status, 302)

    // 4. Verify ascending keyset list() and iterate() on the team scope.
    const teamPage = await auditLog.list({
      scope: { type: 'team', id: team.id },
      order: 'asc',
      limit: 10,
    })
    assert.deepEqual(
      teamPage.items.map((item) => item.action),
      ['membership.first_member', 'membership.granted', 'team.renamed']
    )

    const renamedEvent = teamPage.items[2]
    assert.equal(renamedEvent.actor.id, String(operator.id))
    assert.equal(renamedEvent.effectiveActor?.id, String(editor.id))
    assert.equal(renamedEvent.effectiveActor?.access, 'edit')
    assert.isString(renamedEvent.effectiveActor?.modeId)

    const iteratedIds: string[] = []
    for await (const event of auditLog.iterate({
      scope: { type: 'team', id: team.id },
      order: 'asc',
      batchSize: 1,
    })) {
      iteratedIds.push(event.id)
    }
    assert.deepEqual(
      iteratedIds,
      teamPage.items.map((item) => item.id)
    )

    // Verify Account Kit credential change and Confirm Action with Password spent events.
    const credentialEvents = await auditLog.list({
      source: 'account-kit',
      action: 'account.credentials.password_change',
      subject: { type: 'user', id: owner.id },
    })
    assert.lengthOf(credentialEvents.items, 1)

    const confirmationEvents = await auditLog.list({
      source: 'confirm-action-with-password',
      action: 'password_confirmation.spent',
      subject: { type: 'user', id: owner.id },
    })
    assert.lengthOf(confirmationEvents.items, 1)
    assert.equal(confirmationEvents.items[0].metadata.operation, 'save-secure-note')

    // 5. Verify `node ace audit-log:export` streams valid chronological NDJSON.
    ace.ui.switchMode('raw')
    const logsBeforeExport = ace.ui.logger.getLogs().length
    const exportCommand = await ace.exec('audit-log:export', [
      '--scope-type=team',
      `--scope-id=${team.id}`,
      '--order=asc',
      '--batch-size=2',
    ])
    assert.notEqual(exportCommand.exitCode, 1)
    const exportedRecords = exportCommand.logger
      .getLogs()
      .slice(logsBeforeExport)
      .map((entry) => JSON.parse(entry.message) as AuditEventRecord)
    assert.deepEqual(
      exportedRecords.map((item) => item.action),
      ['membership.first_member', 'membership.granted', 'team.renamed']
    )
  })
})
