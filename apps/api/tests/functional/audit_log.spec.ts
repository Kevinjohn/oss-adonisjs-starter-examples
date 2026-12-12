import { DateTime } from 'luxon'
import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import ace from '@adonisjs/core/services/ace'
import auditLog from '@kevinjohn/adonisjs-audit-log/services/main'
import type { AuditEventRecord } from '@kevinjohn/adonisjs-audit-log/types'
import { masqueradeOperatorEmails } from '#config/operators'
import User from '#models/user'
import { notifications } from '#services/account_kit_notifications'
import { grantAdmission, grantAdmittedOwner } from '#tests/helpers/admission'
import { truncateDatabase } from '#tests/helpers/database'
import { tokenFrom } from '#tests/helpers/link_tokens'
import { responseBody } from '#tests/helpers/response_body'

const password = 'AuditLogPass123!'

test.group('audit log suite integration', (group) => {
  async function login(client: ApiClient, email: string, currentPassword = password) {
    const response = await client
      .post('/api/v1/auth/login')
      .json({ email, password: currentPassword })
    response.assertStatus(200)
    return responseBody<{ data: { token: string } }>(response).data.token
  }

  group.each.setup(truncateDatabase)
  group.each.setup(async () => {
    const originalOperators = [...masqueradeOperatorEmails]
    masqueradeOperatorEmails.clear()
    return () => {
      masqueradeOperatorEmails.clear()
      for (const email of originalOperators) masqueradeOperatorEmails.add(email)
    }
  })

  test('records account-kit, access-control, admission, and masquerade events and streams NDJSON export', async ({
    client,
    assert,
  }) => {
    notifications.reset()

    const owner = await User.create({
      fullName: 'Owner',
      email: 'audit-owner@example.test',
      password,
      emailVerifiedAt: DateTime.utc(),
    })
    await grantAdmittedOwner(owner)

    const operator = await User.create({
      fullName: 'Operator',
      email: 'audit-operator@example.test',
      password,
      emailVerifiedAt: DateTime.utc(),
    })
    await grantAdmission(operator)
    masqueradeOperatorEmails.add(operator.email)

    // 1. Create team -> Access Control records membership.first_member inside the transaction.
    const ownerToken = await login(client, owner.email)
    const createdTeam = await client
      .post('/api/v1/teams')
      .bearerToken(ownerToken)
      .json({ name: 'Apollo' })
    createdTeam.assertStatus(201)
    const teamId = String(responseBody<{ id: number }>(createdTeam).id)

    // 2. Invite, accept, and approve admission -> Account Kit + Access Control + Admission events.
    const invited = await client
      .post('/api/v1/account/invitations')
      .bearerToken(ownerToken)
      .json({ email: 'audit-editor@example.test', role: 'editor', scope: teamId })
    invited.assertStatus(201)

    const inviteNotice = notifications.events.findLast(
      (entry) => entry.kind === 'invitation' && entry.recipient === 'audit-editor@example.test'
    )
    assert.isDefined(inviteNotice)

    const accepted = await client
      .post(`/api/v1/auth/invitations/${encodeURIComponent(tokenFrom(inviteNotice!.value))}`)
      .json({ password, passwordConfirmation: password })
    accepted.assertStatus(201)

    const editor = await User.findByOrFail('email', 'audit-editor@example.test')
    const approved = await client
      .post(`/api/v1/account/admissions/${editor.id}/approve`)
      .bearerToken(ownerToken)
      .json({})
    approved.assertStatus(200)

    // 3. Change password -> Account Kit transactional credential-change audit row.
    const nextPassword = 'AuditLogPass456!'
    const changed = await client.post('/api/v1/account/password').bearerToken(ownerToken).json({
      currentPassword: password,
      newPassword: nextPassword,
      newPasswordConfirmation: nextPassword,
    })
    changed.assertStatus(200)

    // 4. Operator masquerades as editor in edit mode and renames the team -> dual-identity event.
    const operatorToken = await login(client, operator.email)
    const idleMode = await client.get('/masquerade').bearerToken(operatorToken)
    idleMode.assertStatus(200)
    const idleContext = responseBody<{ contextToken: string }>(idleMode).contextToken

    const started = await client
      .post('/masquerade/start')
      .bearerToken(operatorToken)
      .header('X-Masquerade-Context', idleContext)
      .json({ targetId: String(editor.id), access: 'edit' })
    started.assertStatus(200)

    const activeMode = await client.get('/masquerade').bearerToken(operatorToken)
    activeMode.assertStatus(200)
    const activeContext = responseBody<{ contextToken: string }>(activeMode).contextToken

    const renamed = await client
      .patch(`/api/v1/teams/${teamId}`)
      .bearerToken(operatorToken)
      .header('X-Masquerade-Context', activeContext)
      .json({ name: 'Gemini' })
    renamed.assertStatus(200)

    // 5. Verify chronological ascending query + bounded keyset iterate() on the team scope.
    const teamPage = await auditLog.list({
      scope: { type: 'team', id: teamId },
      order: 'asc',
      limit: 10,
    })
    assert.deepEqual(
      teamPage.items.map((item) => item.action),
      ['membership.first_member', 'membership.invitation_accepted', 'team.renamed']
    )

    const renamedEvent = teamPage.items[2]
    assert.equal(renamedEvent.actor.id, String(operator.id))
    assert.equal(renamedEvent.effectiveActor?.id, String(editor.id))
    assert.equal(renamedEvent.effectiveActor?.access, 'edit')
    assert.isString(renamedEvent.effectiveActor?.modeId)
    assert.equal(renamedEvent.metadata.name, 'Gemini')

    const iteratedIds: string[] = []
    for await (const event of auditLog.iterate({
      scope: { type: 'team', id: teamId },
      order: 'asc',
      batchSize: 1,
    })) {
      iteratedIds.push(event.id)
    }
    assert.deepEqual(
      iteratedIds,
      teamPage.items.map((item) => item.id)
    )

    // Verify Account Kit credential change and Account Admission approval events were captured.
    const credentialEvents = await auditLog.list({
      source: 'account-kit',
      action: 'account.credentials.password_change',
      subject: { type: 'user', id: owner.id },
    })
    assert.lengthOf(credentialEvents.items, 1)
    assert.isString(credentialEvents.items[0].operationId)

    const admissionEvents = await auditLog.list({
      source: 'account-admission',
      action: 'admission.approved',
      subject: { type: 'user', id: editor.id },
    })
    assert.lengthOf(admissionEvents.items, 1)
    assert.equal(admissionEvents.items[0].actor.id, String(owner.id))

    // 6. Verify `node ace audit-log:export` streams valid chronological NDJSON.
    ace.ui.switchMode('raw')
    const logsBeforeExport = ace.ui.logger.getLogs().length
    const exportCommand = await ace.exec('audit-log:export', [
      '--scope-type=team',
      `--scope-id=${teamId}`,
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
      ['membership.first_member', 'membership.invitation_accepted', 'team.renamed']
    )
  })
})
