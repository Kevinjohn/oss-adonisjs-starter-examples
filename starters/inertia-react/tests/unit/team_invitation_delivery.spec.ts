import { test } from '@japa/runner'
import type { HttpContext } from '@adonisjs/core/http'
import { E_ACCOUNT_KIT_DELIVERY, E_ACCOUNT_KIT_POST_COMMIT } from '@kevinjohn/adonisjs-account-kit'
import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import TeamInvitationsController from '#controllers/team_invitations_controller'

test.group('team invitation delivery', () => {
  function makeContext() {
    const flashes: Array<[string, string]> = []
    const ctx = {
      request: {
        async validateUsing() {
          return { email: 'friend@example.test', role: 'viewer', params: { scopeId: 7 } }
        },
      },
      auth: { getUserOrFail: () => ({ id: 1 }) },
      response: { redirect: () => ({ toRoute: (route: string) => route }) },
      session: { flash: (key: string, value: string) => flashes.push([key, value]) },
      logger: { error: () => {} },
    } as unknown as HttpContext
    return { ctx, flashes }
  }

  function replaceSend(failure?: Error) {
    const original = kit.invitations.send
    kit.invitations.send = async () => {
      if (failure) throw failure
      return undefined as never
    }
    return () => {
      kit.invitations.send = original
    }
  }

  test('says the invitation was sent only when it was', async ({ assert, cleanup }) => {
    const { ctx, flashes } = makeContext()
    cleanup(replaceSend())
    await new TeamInvitationsController().store(ctx)
    assert.deepEqual(flashes, [['success', 'Invitation sent to friend@example.test.']])
  })

  test('says the email could not be sent when delivery fails', async ({ assert, cleanup }) => {
    const { ctx, flashes } = makeContext()
    cleanup(replaceSend(new E_ACCOUNT_KIT_DELIVERY('private mail transport detail')))
    await new TeamInvitationsController().store(ctx)
    assert.deepEqual(flashes, [
      [
        'error',
        'The invitation to friend@example.test was saved, but the email could not be sent.',
      ],
    ])
  })

  test('says the email may not have been sent when a follow-up fails', async ({
    assert,
    cleanup,
  }) => {
    const { ctx, flashes } = makeContext()
    cleanup(replaceSend(new E_ACCOUNT_KIT_POST_COMMIT('private observer detail')))
    await new TeamInvitationsController().store(ctx)
    assert.lengthOf(flashes, 1)
    assert.equal(flashes[0]![0], 'error')
    assert.include(flashes[0]![1], 'may not have been sent')
  })
})
