import factory from '@adonisjs/lucid/factories'
import Team from '#models/team'

/** Creates teams for application tests. */
export const TeamFactory = factory
  .define(Team, ({ faker }) => ({ name: faker.company.name() }))
  .build()
