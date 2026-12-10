import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'
import { test } from '@japa/runner'
import ace from '@adonisjs/core/services/ace'
import database from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import accessControl from '#config/access_control'
import User from '#models/user'
import { UserFactory } from '#database/factories/user_factory'
import env from '#start/env'
import { TransactionManager } from '@kevinjohn/adonisjs-account-kit/transaction'
import { notifications } from '#services/account_kit_notifications'
import { grantAdmittedOwner } from '#tests/helpers/admission'
import { tokenFrom } from '#tests/helpers/link_tokens'
import { responseBody } from '#tests/helpers/response_body'
import { truncateDatabase } from '#tests/helpers/database'

const password = 'MarathonPass123!'

test.group('API lifecycle marathon', (group) => {
  group.each.setup(truncateDatabase)

  test('registers, gates, admits, re-gates, operates, restores and backs up one account', async ({
    client,
    assert,
    cleanup,
    db,
  }) => {
    const suffix = randomUUID()
    const email = `marathon-${suffix}@example.test`
    const operator = await UserFactory.merge({
      email: `operator-${suffix}@example.test`,
      password: 'OperatorPass123!',
      emailVerifiedAt: DateTime.utc(),
    }).create()
    await grantAdmittedOwner(operator)
    operator.isSoftDeleteAdmin = true
    await operator.save()

    const registration = await client.visit('auth.new_account.store').json({
      fullName: 'Marathon Member',
      email,
      password,
      passwordConfirmation: password,
    })
    registration.assertStatus(200)
    const verificationNotice = notifications.events.find(
      (event) => event.kind === 'verification' && event.recipient === email
    )
    assert.isDefined(verificationNotice)
    const verificationToken = tokenFrom(verificationNotice!.value)
    const verification = await client
      .visit('auth.email_verifications.complete', { token: verificationToken })
      .json({
        password,
        passwordConfirmation: password,
      })
    verification.assertStatus(200)
    assert.equal(responseBody<{ result: string }>(verification).result, 'verified')
    const member = await User.findByOrFail('email', email)
    const GrantInvitation = await ace.find('admission:grant-invitation')
    if (!GrantInvitation) throw new Error('admission:grant-invitation is not registered')
    assert.isNotNull(member.emailVerifiedAt)
    const initialLogin = await client.visit('auth.access_tokens.store').json({ email, password })
    initialLogin.assertStatus(200)
    const signupToken = responseBody<{ data: { token: string } }>(initialLogin).data.token
    const initialGate = await client.visit('reports.index').bearerToken(signupToken)
    initialGate.assertStatus(403)
    assert.equal(
      responseBody<{ errors: Array<{ code: string }> }>(initialGate).errors[0].code,
      'E_ACCOUNT_KIT_ADMISSION_REQUIRED'
    )

    const requested = await client.visit('account.admissions.request').bearerToken(signupToken)
    requested.assertStatus(200)
    assert.isString(responseBody<{ requestedAt: string }>(requested).requestedAt)
    const invitationEvidence = await ace.create(GrantInvitation, [email])
    invitationEvidence.ui.switchMode('raw')
    await invitationEvidence.exec()
    invitationEvidence.assertSucceeded()
    invitationEvidence.assertLog(
      JSON.stringify({ result: 'granted', userId: member.id, email, role: null })
    )

    const approved = await client
      .visit('account.admissions.approve', { id: member.id })
      .withGuard('api')
      .loginAs(operator)
    approved.assertStatus(200)
    assert.containsSubset(approved.body(), {
      approval: { status: 'approved', actorId: operator.id },
    })
    const admittedLogin = await client.visit('auth.access_tokens.store').json({ email, password })
    admittedLogin.assertStatus(200)
    const admittedToken = responseBody<{ data: { token: string } }>(admittedLogin).data.token
    const admittedGate = await client.visit('reports.index').bearerToken(admittedToken)
    admittedGate.assertStatus(200)

    const revoked = await client
      .visit('account.admissions.revoke', { id: member.id })
      .withGuard('api')
      .loginAs(operator)
    revoked.assertStatus(200)
    assert.equal(responseBody<{ approval: { status: string } }>(revoked).approval.status, 'revoked')
    const revokedGate = await client.visit('reports.index').bearerToken(admittedToken)
    revokedGate.assertStatus(403)
    assert.equal(
      responseBody<{ decision: { requirements: { approval: { status: string } } } }>(revokedGate)
        .decision.requirements.approval.status,
      'revoked'
    )

    const reapproved = await client
      .visit('account.admissions.approve', { id: member.id })
      .withGuard('api')
      .loginAs(operator)
    reapproved.assertStatus(200)
    const login = await client.visit('auth.access_tokens.store').json({ email, password })
    login.assertStatus(200)
    const bearer = responseBody<{ data: { token: string } }>(login).data.token
    const modeResponse = await client.visit('masquerade.status').bearerToken(bearer)
    modeResponse.assertStatus(200)
    const mode = responseBody<{ contextToken: string }>(modeResponse)

    const createdTeam = await client
      .visit('business.teams.store')
      .bearerToken(bearer)
      .header('X-Masquerade-Context', mode.contextToken)
      .json({ name: 'Lifecycle team' })
    createdTeam.assertStatus(201)
    const scopeId = String(responseBody<{ id: number }>(createdTeam).id)
    const team = await client
      .visit('business.teams.show', { scopeId })
      .bearerToken(bearer)
      .header('X-Masquerade-Context', mode.contextToken)
    team.assertStatus(200)
    assert.equal(responseBody<{ name: string }>(team).name, 'Lifecycle team')
    const renamed = await client
      .visit('business.teams.update', { scopeId })
      .bearerToken(bearer)
      .header('X-Masquerade-Context', mode.contextToken)
      .json({ name: 'Lifecycle team updated' })
    renamed.assertStatus(200)

    const noteInput = {
      body: 'Write once through the lifecycle journey',
      commandId: `marathon-${suffix}`,
      requestKey: `replay-${suffix}`,
    }
    const firstWrite = await client.visit('notes.store').bearerToken(bearer).json(noteInput)
    firstWrite.assertStatus(201)
    const replay = await client.visit('notes.store').bearerToken(bearer).json(noteInput)
    replay.assertStatus(201)
    assert.isFalse(responseBody<{ replayed: boolean }>(firstWrite).replayed)
    assert.deepEqual(replay.body(), {
      replayed: true,
      result: responseBody<{ result: unknown }>(firstWrite).result,
    })
    await db.assertHas('notes', { user_id: member.id }, 1)
    await db.assertHas('request_receipts', { command_id: noteInput.commandId }, 1)

    await new TransactionManager(database).run((trx) =>
      accessControl.memberships.grant({
        scopeId,
        userId: operator.id,
        role: 'viewer',
        trx,
      })
    )
    await accessControl.memberships.transferOwnership({
      actor: { id: member.id },
      scopeId,
      toUserId: operator.id,
    })
    const deleted = await client.visit('account.account_deletion.destroy').bearerToken(bearer)
    deleted.assertStatus(204)
    await db.assertMissing('users', { id: member.id, deleted_at: null })
    const refusedLogin = await client.visit('auth.access_tokens.store').json({ email, password })
    refusedLogin.assertStatus(401)
    const restored = await client
      .visit('deleted_users.deleted_users.restore', { id: member.id })
      .withGuard('api')
      .loginAs(operator)
    restored.assertStatus(200)
    await db.assertHas('users', { id: member.id, email, deleted_at: null }, 1)
    const restoredLogin = await client.visit('auth.access_tokens.store').json({ email, password })
    restoredLogin.assertStatus(200)
    const restoredBearer = responseBody<{ data: { token: string } }>(restoredLogin).data.token
    const restoredAccess = await client.visit('reports.index').bearerToken(restoredBearer)
    restoredAccess.assertStatus(403)
    assert.equal(
      responseBody<{ errors: Array<{ code: string }> }>(restoredAccess).errors[0].code,
      'E_ACCOUNT_KIT_ADMISSION_REQUIRED'
    )
    const restoredInvitationEvidence = await ace.create(GrantInvitation, [email])
    restoredInvitationEvidence.ui.switchMode('raw')
    await restoredInvitationEvidence.exec()
    restoredInvitationEvidence.assertSucceeded()
    restoredInvitationEvidence.assertLog(
      JSON.stringify({ result: 'granted', userId: member.id, email, role: null })
    )
    const restoredApproval = await client
      .visit('account.admissions.approve', { id: member.id })
      .withGuard('api')
      .loginAs(operator)
    restoredApproval.assertStatus(200)
    const freshLogin = await client.visit('auth.access_tokens.store').json({ email, password })
    freshLogin.assertStatus(200)
    const freshBearer = responseBody<{ data: { token: string } }>(freshLogin).data.token
    const restoredAdmission = await client.visit('reports.index').bearerToken(freshBearer)
    restoredAdmission.assertStatus(200)

    if (env.get('DB_CONNECTION', 'sqlite') === 'sqlite') {
      const scratch = await mkdtemp(join(tmpdir(), 'api-lifecycle-marathon-'))
      cleanup(() => rm(scratch, { recursive: true, force: true }))
      const backupDirectory = join(scratch, 'backups')
      const target = join(scratch, 'restored.sqlite3')
      // `create` writes to the directory the `sqlite.backup` singleton read from config at boot,
      // so only a child process can point it at this scratch directory.
      const backup = (...args: string[]) =>
        promisify(execFile)(process.execPath, ['ace', 'db:backup', ...args], {
          env: {
            ...process.env,
            NODE_ENV: 'test',
            DB_CONNECTION: 'sqlite',
            SQLITE_BACKUP_DIRECTORY: backupDirectory,
          },
        })
      await backup('create')
      const verified = await backup('verify')
      assert.match(verified.stdout, /Bundle .* verified/)
      await backup('restore-prepare', '--target', target)
      const staged = new DatabaseSync(target, { readOnly: true })
      try {
        const backupUser = staged
          .prepare('SELECT email FROM users WHERE id = ? AND deleted_at IS NULL')
          .get(member.id) as { email: string } | undefined
        assert.deepEqual(backupUser, { email })
        const backupTeam = staged
          .prepare('SELECT name FROM teams WHERE id = ?')
          .get(Number(scopeId)) as { name: string } | undefined
        assert.deepEqual(backupTeam, { name: 'Lifecycle team updated' })
        const backupNote = staged
          .prepare('SELECT body FROM notes WHERE user_id = ?')
          .get(member.id) as { body: string } | undefined
        assert.deepEqual(backupNote, { body: noteInput.body })
        const integrity = staged.prepare('PRAGMA integrity_check').get() as Record<string, string>
        assert.deepEqual(integrity, { integrity_check: 'ok' })
      } finally {
        staged.close()
      }
    }
  })
})
