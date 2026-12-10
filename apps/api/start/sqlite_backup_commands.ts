import type { CommandMetaData } from '@adonisjs/core/types/ace'
import backupProfile from '#config/backup_profile'

export async function getMetaData() {
  if (!(await backupProfile.usesSqlite())) return []
  const loader = await import('@kevinjohn/adonisjs-sqlite-backup/commands')
  return loader.getMetaData()
}

export async function getCommand(metaData: CommandMetaData) {
  const loader = await import('@kevinjohn/adonisjs-sqlite-backup/commands')
  return loader.getCommand(metaData)
}
