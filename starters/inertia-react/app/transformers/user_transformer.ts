import type User from '#models/user'
import { BaseTransformer } from '@adonisjs/core/transformers'

/** Exposes the account fields used by Inertia pages. */
export default class UserTransformer extends BaseTransformer<User> {
  toObject() {
    return this.pick(this.resource, [
      'id',
      'fullName',
      'email',
      'createdAt',
      'updatedAt',
      'initials',
    ])
  }
}
