import { test } from '@japa/runner'
import type { HttpContext } from '@adonisjs/core/http'
import { E_ACCOUNT_KIT_DELIVERY, E_ACCOUNT_KIT_POST_COMMIT } from '@kevinjohn/adonisjs-account-kit'
import { fakeAccountKit } from '@kevinjohn/adonisjs-account-kit/testing'
import app from '@adonisjs/core/services/app'
import TeamInvitationsController from '#controllers/team_invitations_controller'

test.group('team invitation delivery', () => {
  function makeContext() {
    const flashes: Array<[string, string]> = []
    const authorizedAbilities: string[] = []
    // These are the only context methods used by the invitation action.
    const ctx = {
      request: {
        async validateUsing() {
          return { email: 'friend@example.test', role: 'viewer', params: { scopeId: 7 } }
        },
      },
      auth: { getUserOrFail: () => ({ id: 1 }) },
      bouncer: { authorize: async (ability: string) => authorizedAbilities.push(ability) },
      response: { redirect: () => ({ toRoute: (route: string) => route }) },
      session: { flash: (key: string, value: string) => flashes.push([key, value]) },
      logger: { error: () => {} },
    } as unknown as HttpContext
    return { ctx, flashes, authorizedAbilities }
  }

  /** Account Kit's own fake: `using` restores the service when the test ends. */
  function fakeSend(failure?: Error) {
    return fakeAccountKit(app, {
      invitations: {
        send: async () => {
          if (failure) throw failure
          // The controller uses only whether delivery resolved, not its receipt.
          return undefined as never
        },
      },
    })
  }

  test('says the invitation was sent only when it was', async ({ assert }) => {
    const { ctx, flashes, authorizedAbilities } = makeContext()
    using fake = await fakeSend()
    void fake
    await new TeamInvitationsController().store(ctx)
    assert.deepEqual(authorizedAbilities, ['invitations:manage'])
    assert.deepEqual(flashes, [['success', 'Invitation sent to friend@example.test.']])
  })

  test('says the email could not be sent when delivery fails', async ({ assert }) => {
    const { ctx, flashes } = makeContext()
    using fake = await fakeSend(new E_ACCOUNT_KIT_DELIVERY('private mail transport detail'))
    void fake
    await new TeamInvitationsController().store(ctx)
    assert.deepEqual(flashes, [
      [
        'error',
        'The invitation to friend@example.test was saved, but the email could not be sent.',
      ],
    ])
  })

  test('says the email may not have been sent when a follow-up fails', async ({ assert }) => {
    const { ctx, flashes } = makeContext()
    using fake = await fakeSend(new E_ACCOUNT_KIT_POST_COMMIT('private observer detail'))
    void fake
    await new TeamInvitationsController().store(ctx)
    assert.lengthOf(flashes, 1)
    assert.equal(flashes[0]![0], 'error')
    assert.include(flashes[0]![1], 'may not have been sent')
  })
})
