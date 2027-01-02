import type { HttpContext } from '@adonisjs/core/http'

/** Sample business routes that show what a masquerade changes and what it blocks. */
export default class MasqueradeSampleController {
  /** The effective account: the target during a masquerade, otherwise the operator. */
  show({ auth }: HttpContext) {
    const user = auth.getUserOrFail()
    return { id: user.id, email: user.email }
  }

  /** The route's `sensitive` marker refuses this during a masquerade. */
  store() {
    return { allowed: true }
  }
}
