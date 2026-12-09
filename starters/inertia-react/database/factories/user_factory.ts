import factory from '@adonisjs/lucid/factories'
import User from '#models/user'

/** Creates starter accounts for tests. */
export const UserFactory = factory
  .define(User, ({ faker }) => ({
    email: faker.internet.email().toLowerCase(),
    password: 'TestAccountPass123!',
  }))
  .build()
