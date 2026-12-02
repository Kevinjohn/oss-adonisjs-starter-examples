import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { test } from '@japa/runner'

test.group('Admission commands', () => {
  test('Ace lists all four commands and loads revoke from the configured API starter', async ({
    assert,
  }) => {
    const runAce = (...args: string[]) =>
      promisify(execFile)(process.execPath, ['ace', ...args], {
        env: { ...process.env, NODE_ENV: 'test' },
      })

    const { stdout } = await runAce('list', '--json')
    const commands: { commandName: string }[] = JSON.parse(stdout)
    assert.sameMembers(
      commands
        .map(({ commandName }) => commandName)
        .filter((name) => name.startsWith('admission:')),
      ['admission:approve', 'admission:bootstrap', 'admission:grant-invitation', 'admission:revoke']
    )
    const revoke = await runAce('admission:revoke', '--help')
    assert.include(revoke.stdout, 'node ace admission:revoke <email>')
  })
})
