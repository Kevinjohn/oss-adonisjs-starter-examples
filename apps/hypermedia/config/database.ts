import app from '@adonisjs/core/services/app'
import env, { ordinaryDatabaseFromLaunch } from '#start/env'
import { defineConfig } from '@adonisjs/lucid'
import { lstatSync, statSync } from 'node:fs'

const testing = app.inTest
const demoSqlite = app.tmpPath('db.sqlite3')
const testSqlite = app.tmpPath('test.sqlite3')

const testFile =
  testing && env.get('DB_CONNECTION', 'sqlite') === 'sqlite'
    ? lstatSync(testSqlite, { throwIfNoEntry: false })
    : undefined
if (testFile) {
  if (testFile.isSymbolicLink()) throw new Error('SQLite test database must not be a symlink')
  if (lstatSync(demoSqlite, { throwIfNoEntry: false })) {
    const selected = statSync(testSqlite)
    const demoFile = statSync(demoSqlite)
    if (selected.dev === demoFile.dev && selected.ino === demoFile.ino) {
      throw new Error('SQLite test database must differ from the demo database')
    }
  }
}
function isValidDatabaseName(name: string | undefined): name is string {
  return (
    !!name?.trim() &&
    !name.includes('\0') &&
    Buffer.byteLength(name, 'utf8') <= 63 &&
    Buffer.from(name, 'utf8').toString('utf8') === name
  )
}
const testDatabase = env.get('DB_TEST_DATABASE')
if (testing && env.get('DB_CONNECTION', 'sqlite') === 'postgres') {
  if (!isValidDatabaseName(ordinaryDatabaseFromLaunch)) {
    throw new Error('PostgreSQL tests require an exported, nonblank ordinary DB_DATABASE')
  }
  if (!isValidDatabaseName(testDatabase)) {
    throw new Error('PostgreSQL tests require an explicit, valid DB_TEST_DATABASE')
  }
  if (testDatabase === ordinaryDatabaseFromLaunch || testDatabase === env.get('DB_DATABASE')) {
    throw new Error('DB_TEST_DATABASE must differ from ordinary DB_DATABASE')
  }
}

const postgresDatabase = testing ? testDatabase : env.get('DB_DATABASE')

const dbConfig = defineConfig({
  /**
   * Default connection used for all queries.
   */
  connection: env.get('DB_CONNECTION', 'sqlite'),
  prettyPrintDebugQueries: true,

  connections: {
    /**
     * SQLite connection (default).
     */
    sqlite: {
      client: 'better-sqlite3',

      connection: {
        filename: testing ? testSqlite : demoSqlite,
      },
      pool: {
        min: 1,
        max: 1,
        afterCreate(connection, callback) {
          connection.pragma('foreign_keys = ON')
          callback(null, connection)
        },
      },

      /**
       * Required by Knex for SQLite defaults.
       */
      useNullAsDefault: true,
      debug: app.inDev,

      migrations: {
        disableRollbacksInProduction: true,
        /**
         * Sort migration files naturally by filename.
         */
        naturalSort: true,

        /**
         * Paths containing migration files.
         */
        paths: ['database/migrations'],
      },

      schemaGeneration: {
        /**
         * Enable schema generation from Lucid models.
         */
        enabled: true,

        /**
         * Custom schema rules file paths.
         */
        rulesPaths: ['./database/schema_rules.js'],
      },
    },

    /**
     * PostgreSQL connection.
     */
    postgres: {
      client: 'pg',
      connection: {
        host: env.get('DB_HOST'),
        port: env.get('DB_PORT'),
        user: env.get('DB_USER'),
        password: env.get('DB_PASSWORD')?.release(),
        database: postgresDatabase,
      },
      migrations: {
        disableRollbacksInProduction: true,
        naturalSort: true,
        paths: ['database/migrations'],
      },
      debug: app.inDev,
    },
  },
})

export default dbConfig
