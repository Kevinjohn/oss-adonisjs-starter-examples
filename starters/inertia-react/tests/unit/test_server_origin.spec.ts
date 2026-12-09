import { readFileSync } from 'node:fs'
import { test } from '@japa/runner'
import app from '@adonisjs/core/services/app'
import env from '#start/env'

test('tests serve on their own port and reach only that server', ({ assert }) => {
  const example = readFileSync(app.makePath('.env.example'), 'utf8')
  const developmentPort = example.match(/^PORT=(\d+)$/m)?.[1]
  assert.exists(developmentPort)
  assert.notEqual(String(env.get('PORT')), developmentPort)
  assert.equal(new URL(env.get('APP_URL')).port, String(env.get('PORT')))
})
