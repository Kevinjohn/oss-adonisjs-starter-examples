import database from '@adonisjs/lucid/services/db'

/** Capture SQL errors from the app's bound Knex client without inspecting HTTP output. */
export function captureDatabaseErrors() {
  const client = database.connection().getWriteClient().client as unknown as {
    on(event: 'query-error', listener: (error: Error) => void): void
    off(event: 'query-error', listener: (error: Error) => void): void
  }
  const errors: string[] = []
  const listener = (error: Error) => errors.push(error.message)
  client.on('query-error', listener)
  return {
    errors,
    restore: () => client.off('query-error', listener),
  }
}
