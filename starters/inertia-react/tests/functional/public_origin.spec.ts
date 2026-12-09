import { spawnSync } from 'node:child_process'
import { test } from '@japa/runner'
import app from '@adonisjs/core/services/app'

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
