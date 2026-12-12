# Cookbook

Start with [Adopt the account packages in an existing app](adopt-in-existing-app.md): guided setup
or application-owned wiring, browser and API differences, provider and middleware order, the
callbacks you supply and each package's verification command.

- [Masquerade with Account Kit](masquerade-with-account-kit.md): block account actions while masquerading and keep logout on the raw guard.
- [Masquerade with Access Control](masquerade-with-access-control.md): resolve effective team membership and keep invitations on the raw account.
- [Soft Delete with Account Kit](soft-delete-with-account-kit.md): delete and restore accounts, and reject sign-in while deleted.
- [Validate the public origin](public-origin.md) before constructing account links.
- [Request Deduplication](duplicate-request-guard.md) for replay-safe note creation.
- [Lucid Checked Columns](checked-columns.md) for validated reading-list labels.
- [Password confirmation](password-confirmation.md) for a one-use secure-note write in the session apps.
- [Account Admission in the API](account-admission.md) for account status, requests and owner decisions.
- [Recover a row from an API starter backup](sqlite-backup.md) using the SQLite backup and restore commands.
- [Audit Log](audit-log.md) for transactional security and domain audit logging, Masquerade dual-identity context, and NDJSON export.
