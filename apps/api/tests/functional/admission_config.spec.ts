import { spawnSync } from 'node:child_process'
import { test } from '@japa/runner'

test.group('Admission session configuration', () => {
  for (const driver of ['cookie', 'memory', 'database'] as const) {
    for (const strategy of ['session', 'access_tokens'] as const) {
      test(`${strategy} authentication with the ${driver} session store`, ({ assert }) => {
        const result = spawnSync(process.execPath, ['ace', 'list:routes'], {
          encoding: 'utf8',
          env: {
            ...process.env,
            NODE_ENV: 'test',
            ACCOUNT_KIT_AUTH_STRATEGY: strategy,
            SESSION_DRIVER: driver,
          },
        })
        const output = result.stdout + result.stderr
        if (strategy === 'session' && driver !== 'database') {
          assert.equal(result.status, 1, output)
          assert.include(output, 'session authentication requires SESSION_DRIVER=database')
        } else {
          assert.equal(result.status, 0, output)
        }
      })
    }
  }
})
