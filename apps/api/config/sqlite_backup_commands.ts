import app from '@adonisjs/core/services/app'
import { EnvLoader, EnvParser } from '@adonisjs/core/env'
import type { CommandMetaData } from '@adonisjs/core/types/ace'

// Ace also loads this file for setup commands before the app environment can be validated.
async function usesSqliteForBackup() {
  const override = process.env.DB_CONNECTION
  if (override !== undefined) return !override || override === 'sqlite'
  const root = app.appRoot
  for (const { contents } of await new EnvLoader(root).load()) {
    const { DB_CONNECTION: connection } = await new EnvParser(contents, root).parse()
    if (connection !== undefined) return !connection || connection === 'sqlite'
  }
  return true
}

export async function getMetaData() {
  if (!(await usesSqliteForBackup())) return []
  const loader = await import('@kevinjohn/adonisjs-sqlite-backup/commands')
  return loader.getMetaData()
}

export async function getCommand(metaData: CommandMetaData) {
  const loader = await import('@kevinjohn/adonisjs-sqlite-backup/commands')
  return loader.getCommand(metaData)
}
