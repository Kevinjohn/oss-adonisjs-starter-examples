import type { HttpContext } from '@adonisjs/core/http'
import kit from '@kevinjohn/adonisjs-account-kit/services/main'
import { prepareAccountDeletion } from '#config/account_kit'
import User from '#models/user'
import { readAccountInput } from '#services/account_input'
import { accountKitSessionGuard } from '#services/account_kit_guards'
import { readAuthStrategy } from '#services/auth_strategy'

export default class AccountDeletionController {
  /** Soft deletes the signed-in account and ends its sign-ins in the same transaction. */
  async destroy({ auth, response, session }: HttpContext) {
    const current = readAccountInput({ auth, session })
    await kit.authentication.changeRestriction({
      userId: current.userId,
      async change(account, trx) {
        await kit.authentication.currentInTransaction(current, trx)
        await prepareAccountDeletion(account, trx)
        const user = await User.findOrFail(account.id, { client: trx })
        await user.delete()
      },
    })
    if (readAuthStrategy() === 'session') {
      await kit.authentication.revokeCredential(accountKitSessionGuard({ auth, session }))
    }
    return response.noContent()
  }
}
