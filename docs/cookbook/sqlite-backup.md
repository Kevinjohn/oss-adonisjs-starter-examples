# Recover a row from an API starter backup

The API starter includes SQLite Backup 0.11.0. This local drill creates a backup of its SQLite database, verifies the bundle, and reads a seeded account from a separate restore file. Run the commands from `apps/api` after completing the [API setup](../../apps/api/README.md#run-it) with `DB_CONNECTION=sqlite`.

Seed the demo accounts. Use a fresh directory for this run so the newest bundle is the one you just created.

```sh
node ace db:seed &&
drill=$(mktemp -d "$PWD/tmp/backup-drill.XXXXXX") &&
export SQLITE_BACKUP_DIRECTORY="$drill/bundles" &&
node ace db:backup create &&
node ace db:backup verify &&
node ace db:backup restore-prepare --target "$drill/restored.sqlite3"
```

With the starter’s default SQLite journal mode, `create` warns that other writers wait during the copy. Run each backup command only after the previous one succeeds. If a command fails, read its terminal diagnostics and stop the drill.

Open the staged file read-only and query the account created by the demo seeder. The command should print `alice@example.com`. The application continues using its original database.

```sh
node --input-type=module - "$drill/restored.sqlite3" <<'JS'
import Database from 'better-sqlite3'

const restored = new Database(process.argv[2], { readonly: true })
const account = restored.prepare('SELECT email FROM users WHERE email = ?').get('alice@example.com')
console.log(account.email)
restored.close()
JS
```

The starter reads the backup directory from its environment when it uses SQLite. Leaving it unset disables backups. When PostgreSQL is selected, the app does not load the SQLite backup commands or service. For another restore, choose a new target filename outside the bundle directory.

<!-- prettier-ignore-start -->

<!-- source: apps/api/config/backup.ts -->
```ts
export default defineConfig({
  directory:
    env.get('DB_CONNECTION', 'sqlite') === 'sqlite'
      ? env.get('SQLITE_BACKUP_DIRECTORY')
      : undefined,
})
```

<!-- prettier-ignore-end -->

## Prune cooperatively from application maintenance code

`node ace db:backup prune` still uses synchronous pruning. Maintenance code can opt in to
`await backup.pruneCooperatively()` on the configured service from
`@kevinjohn/adonisjs-sqlite-backup/services/main`. The service uses the same retention and
lock-timeout settings as its regular prune method.

With an explicitly chosen archive directory, use `BackupArchive` from the package root.

```ts
import { BackupArchive } from '@kevinjohn/adonisjs-sqlite-backup'

const archive = new BackupArchive('/absolute/path/to/backups')
const result = await archive.pruneCooperatively({ keep: 7 })
```

The event loop can run between bundle checks. Each bundle's integrity and hash checks and
the removal pass still run synchronously. The archive lock is held across yields through
completion, so other archive writers must wait or report a lock conflict. The
[API backup integration test](../../apps/api/tests/functional/sqlite_backup.spec.ts) prunes
real CLI-created bundles and verifies the retained recovery point.
