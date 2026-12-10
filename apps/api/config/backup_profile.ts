import app from '@adonisjs/core/services/app'
import { EnvLoader, EnvParser } from '@adonisjs/core/env'

// Ace also loads this file for setup commands before the app environment can be validated.
export default {
  async usesSqlite() {
    const override = process.env.DB_CONNECTION
    if (override !== undefined) return !override || override === 'sqlite'
    const root = app.appRoot
    for (const { contents } of await new EnvLoader(root).load()) {
      const { DB_CONNECTION: connection } = await new EnvParser(contents, root).parse()
      if (connection !== undefined) return !connection || connection === 'sqlite'
    }
    return true
  },
}
