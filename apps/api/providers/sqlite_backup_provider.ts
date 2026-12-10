import PackageSqliteBackupProvider from '@kevinjohn/adonisjs-sqlite-backup/sqlite_backup_provider'

/** Registers SQLite Backup only for an app using the SQLite connection. */
export default class SqliteBackupProvider extends PackageSqliteBackupProvider {
  register() {
    if (this.app.config.get('database.connection') === 'sqlite') super.register()
  }
}
