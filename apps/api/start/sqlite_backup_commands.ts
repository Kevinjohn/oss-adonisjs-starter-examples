import type { CommandMetaData } from '@adonisjs/core/types/ace'
import app from '@adonisjs/core/services/app'
import { resolveDatabaseConnection } from '#config/backup_profile'

export async function getMetaData() {
  if ((await resolveDatabaseConnection(app.appRoot)) !== 'sqlite') return []
  const loader = await import('@kevinjohn/adonisjs-sqlite-backup/commands')
  return loader.getMetaData()
}

export async function getCommand(metaData: CommandMetaData) {
  const loader = await import('@kevinjohn/adonisjs-sqlite-backup/commands')
  return loader.getCommand(metaData)
}
