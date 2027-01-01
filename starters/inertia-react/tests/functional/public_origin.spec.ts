import { spawnSync } from 'node:child_process'
import { test } from '@japa/runner'
import app from '@adonisjs/core/services/app'
import { UserFactory } from '#database/factories/user_factory'
import { setupAccountDatabase } from '#tests/helpers/account_database'
import { InertiaSession } from '#tests/helpers/inertia_session'

test.group('public origin configuration', () => {
  /** Lets the production subprocess load its own port and backing stores. */
  function productionEnvironment(origin: string) {
    const environment: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_ENV: 'production',
      APP_URL: origin,
    }
    delete environment.SESSION_DRIVER
    delete environment.LIMITER_STORE
    delete environment.PORT
    return environment
  }

  test('accepts a public HTTPS origin for production links', ({ assert }) => {
    const result = spawnSync(
      process.execPath,
      [
        '--import=@poppinss/ts-exec',
        '--input-type=module',
        '-e',
        "const { publicOrigin } = await import('#config/public_origin'); console.log(publicOrigin)",
      ],
      {
        encoding: 'utf8',
        cwd: app.makePath(),
        env: productionEnvironment('https://example.com'),
      }
    )
    assert.equal(result.status, 0, result.stderr)
    assert.equal(result.stdout.trim(), 'https://example.com')
  })

  test('refuses an insecure public URL at application boot', ({ assert }) => {
    const result = spawnSync(process.execPath, ['ace', 'list:routes'], {
      encoding: 'utf8',
      cwd: app.makePath(),
      env: productionEnvironment('http://app.example.com'),
    })
    assert.equal(result.status, 1)
    assert.include(
      result.stdout + result.stderr,
      'APP_URL: public production origins require HTTPS'
    )
  })
})

test.group('browser write origin checks', (group) => {
  group.each.setup(setupAccountDatabase)

  test('requires CSRF and refuses foreign origins even with a valid token', async ({
    assert,
    db,
  }) => {
    const password = 'OriginGuardPass123!'
    const user = await UserFactory.merge({ fullName: 'Original Name', password }).create()
    const session = new InertiaSession()
    await session.login(user.email, password)

    const origin = process.env.APP_URL!
    const path = '/settings/profile'
    const form = { fullName: 'Updated Name', currentPassword: password }
    const missingToken = await session.request(path, form, 'POST', {
      'origin': origin,
      'referer': new URL(path, origin).href,
      'x-xsrf-token': '',
    })
    assert.equal(missingToken.status, 302)
    const retry = await session.readPage(path)
    assert.equal(retry.flash?.error, 'The form expired. Please try again.')

    for (const headers of [
      { 'origin': 'http://localhost:4444', 'sec-fetch-site': 'same-site' },
      { 'origin': 'null', 'sec-fetch-site': 'same-origin' },
    ]) {
      const denied = await session.request(path, form, 'POST', headers)
      assert.equal(denied.status, 403)
      assert.deepEqual(await denied.json(), {
        errors: [{ code: 'E_ORIGIN_GUARD_REJECTED', message: 'Cross-site request rejected.' }],
      })
    }
    await db.assertHas('users', { id: user.id, full_name: 'Original Name' })

    const accepted = await session.request(path, form, 'POST', {
      'origin': origin,
      'sec-fetch-site': 'same-origin',
    })
    assert.equal(accepted.status, 302)
    await db.assertHas('users', { id: user.id, full_name: 'Updated Name' })
  })
})
