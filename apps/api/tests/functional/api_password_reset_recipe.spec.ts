import { randomUUID } from 'node:crypto'
import { test } from '@japa/runner'
import database from '@adonisjs/lucid/services/db'
import limiter from '@adonisjs/limiter/services/main'
import { captureNotifications } from '@kevinjohn/adonisjs-account-kit/testing/notifications'
import { UserFactory } from '#database/factories/user_factory'
import { notifyOverrides } from '#config/account_kit'
import { loginRequest } from '#tests/helpers/account_credentials'
import { ACCESS_TOKENS_ONLY, isSessionStrategy } from '#tests/helpers/strategy'
import { responseBody } from '#tests/helpers/response_body'
import { truncateDatabase } from '#tests/helpers/database'

const originalPassword = 'OriginalPass123!'
const replacementPassword = 'ReplacementPass123!'

test.group('api password reset recipe', (group) => {
  group.each.setup(truncateDatabase)

  test('the original login and both bearer credentials obey the complete reset lifecycle', async ({
    client,
    assert,
    cleanup,
    db,
  }) => {
    const capture = captureNotifications()
    const previous = notifyOverrides.passwordResetProvision
    notifyOverrides.passwordResetProvision = capture.notify.passwordResetProvision
    cleanup(() => {
      notifyOverrides.passwordResetProvision = previous
    })

    const user = await UserFactory.merge({
      fullName: 'Recipe Owner',
      email: `recipe-${randomUUID()}@example.test`,
      password: originalPassword,
    }).create()
    const login = async (password: string) => {
      await limiter.clear()
      return loginRequest(client, user.email, password)
    }
    const tokens: string[] = []
    for (let index = 0; index < 2; index++) {
      const response = await login(originalPassword)
      assert.equal(response.status(), 200)
      const body = responseBody<{ data: { token: string } }>(response)
      assert.isString(body.data.token)
      tokens.push(body.data.token)
    }
    const credentialsHaveStatus = async (status: number) => {
      for (const token of tokens) {
        const response = await client.visit('account.profile.show').bearerToken(token)
        assert.equal(response.status(), status)
      }
    }
    assert.notEqual(tokens[0], tokens[1])
    await credentialsHaveStatus(200)
    await user.refresh()
    let savedHash = user.password
    const unchanged = async () => {
      await user.refresh()
      assert.equal(user.password, savedHash)
      await db.assertHas('users', { id: user.id, password: savedHash })
      await credentialsHaveStatus(200)
    }
    const requestProof = async () => {
      // This lifecycle checks proofs, not the independent request-throttling policy.
      await limiter.clear()
      const response = await client
        .visit('auth.password_resets.request')
        .json({ email: user.email })
      assert.equal(response.status(), 202)
      return capture.tokenFor('passwordResetProvision', user.email)
    }
    const submit = async (token: string, confirmation = replacementPassword) => {
      await limiter.clear()
      return client.visit('auth.password_resets.complete', { token }).json({
        password: replacementPassword,
        passwordConfirmation: confirmation,
      })
    }

    await limiter.clear()
    const first = await client.visit('auth.password_resets.request').json({ email: user.email })
    await limiter.clear()
    const unknown = await client
      .visit('auth.password_resets.request')
      .json({ email: `missing-${randomUUID()}@example.test` })
    assert.equal(first.status(), 202)
    assert.equal(unknown.status(), 202)
    assert.deepEqual(first.body(), unknown.body())
    const proof = capture.tokenFor('passwordResetProvision', user.email)
    for (let index = 0; index < 2; index++) {
      const inspection = await client.visit('auth.password_resets.inspect', { token: proof })
      assert.equal(inspection.status(), 200)
      assert.deepEqual(inspection.body(), { valid: true })
    }
    const invalidConfirmation = await submit(proof, 'DifferentPass123!')
    assert.equal(invalidConfirmation.status(), 422)
    await unchanged()
    const invalidProof = await submit('not-a-proof')
    assert.equal(invalidProof.status(), 400)
    assert.equal(
      responseBody<{ errors: [{ code: string }] }>(invalidProof).errors[0].code,
      'E_ACCOUNT_KIT_INVALID_PASSWORD_TOKEN'
    )
    await unchanged()

    await database
      .from('password_reset_tokens')
      .where('tokenable_id', user.id)
      .update({ expires_at: new Date(Date.now() - 3600000).toISOString() })
    const expiredProof = await submit(proof)
    assert.equal(expiredProof.status(), 400)
    assert.equal(
      responseBody<{ errors: [{ code: string }] }>(expiredProof).errors[0].code,
      'E_ACCOUNT_KIT_INVALID_PASSWORD_TOKEN'
    )
    await unchanged()

    const previousProof = await requestProof()
    const previousInspection = await client.visit('auth.password_resets.inspect', {
      token: previousProof,
    })
    assert.equal(previousInspection.status(), 200)
    const replacement = await requestProof()
    assert.notEqual(replacement, previousProof)
    const replacedProof = await submit(previousProof)
    assert.equal(replacedProof.status(), 400)
    assert.equal(
      responseBody<{ errors: [{ code: string }] }>(replacedProof).errors[0].code,
      'E_ACCOUNT_KIT_INVALID_PASSWORD_TOKEN'
    )
    await unchanged()
    const completion = await submit(replacement)
    assert.equal(completion.status(), 202)
    assert.deepEqual(completion.body(), { message: 'Password reset.' })
    await credentialsHaveStatus(401)
    const oldPasswordLogin = await login(originalPassword)
    assert.equal(oldPasswordLogin.status(), 401)
    const newPasswordLogin = await login(replacementPassword)
    assert.equal(newPasswordLogin.status(), 200)

    tokens.length = 0
    for (let index = 0; index < 2; index++) {
      const response = await login(replacementPassword)
      assert.equal(response.status(), 200)
      const body = responseBody<{ data: { token: string } }>(response)
      assert.isString(body.data.token)
      tokens.push(body.data.token)
    }
    assert.notEqual(tokens[0], tokens[1])
    await user.refresh()
    savedHash = user.password
    const consumedProof = await submit(replacement)
    assert.equal(consumedProof.status(), 400)
    assert.equal(
      responseBody<{ errors: [{ code: string }] }>(consumedProof).errors[0].code,
      'E_ACCOUNT_KIT_INVALID_PASSWORD_TOKEN'
    )
    await unchanged()
  }).skip(isSessionStrategy, ACCESS_TOKENS_ONLY)

  test('a mixed-case native signup can sign in and request a reset', async ({
    client,
    assert,
    cleanup,
  }) => {
    const capture = captureNotifications()
    const previous = notifyOverrides.passwordResetProvision
    notifyOverrides.passwordResetProvision = capture.notify.passwordResetProvision
    cleanup(() => {
      notifyOverrides.passwordResetProvision = previous
    })

    const email = `Signup-${randomUUID()}@Example.test`
    const signup = await client.visit('auth.new_account.store').json({
      fullName: 'New Recipe Account',
      email,
      password: originalPassword,
      passwordConfirmation: originalPassword,
    })
    assert.equal(signup.status(), 200)
    const login = await loginRequest(client, email, originalPassword)
    assert.equal(login.status(), 200)
    await limiter.clear()
    const request = await client.visit('auth.password_resets.request').json({ email })
    assert.equal(request.status(), 202)
    assert.isString(capture.tokenFor('passwordResetProvision', email.toLowerCase()))
  }).skip(isSessionStrategy, ACCESS_TOKENS_ONLY)
})
