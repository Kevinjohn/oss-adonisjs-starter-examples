# US-DELETE-02 — Review deleted accounts

As a configured soft-delete administrator, I want to review deleted accounts so that I can find an account eligible for restoration.

**Status:** Current.
**Access:** The Inertia React starter requires a confirmed raw `web` account outside masquerade. The browser examples check the effective session account. API checks the configured raw account after `accountAccess()`. The selected account must have `is_soft_delete_admin` set to true.
**Entry:** Browser kits: “Deleted accounts” opens `GET /admin/deleted-users`; API: `GET /api/v1/admin/deleted-users`.
**Documentation:** [Soft-delete administration guide](../../docs/cookbook/soft-delete-with-account-kit.md#expose-deleted-account-administration).
**Source:** [Hypermedia admin routes](../../apps/hypermedia/start/routes/admin.ts), [API admin routes](../../apps/api/start/routes/admin.ts).
**Coverage:** [API HTTP routes](../../apps/api/tests/functional/soft_delete.spec.ts), [API access gates](../../apps/api/tests/functional/account_deletion_access.spec.ts), [Hypermedia routes](../../apps/hypermedia/tests/functional/soft_delete.spec.ts), [React routes](../../apps/inertia-react/tests/functional/soft_delete.spec.ts), [Vue routes](../../apps/inertia-vue/tests/functional/soft_delete.spec.ts), and [Hypermedia browser journey](../../apps/hypermedia/tests/browser/soft_delete.spec.ts), [React browser journey](../../apps/inertia-react/tests/browser/soft_delete.spec.ts), [Vue browser journey](../../apps/inertia-vue/tests/browser/soft_delete.spec.ts).

## Acceptance criteria

- There are no editable fields. The browser navigation shows “Deleted accounts” when the current identity has the administrator flag.
- The starter hides **Deleted accounts** while masquerading and blocks a direct request through the route middleware. The browser examples check the effective target during support mode. API uses the selected raw bearer or native web session guard and rejects invalid or restricted credentials through `accountAccess()` before checking the administrator flag.
- A caller who passes the route gates but lacks the flag receives `403` and no list.
- Authorized results include only deleted users, newest deletion first. The browser shows email, calendar date of deletion and `Restore <email>`, or “No account is deleted.” API returns an array with `id`, `email` and `deletedAt` (ISO timestamp or null), or an empty array.

## User flow

```mermaid
flowchart TD
    Browser["Open Deleted accounts"] --> BrowserAccount{"Session accepted for this app and page?"}
    API["Send GET /api/v1/admin/deleted-users"] --> APIAccount{"Current raw API credential accepted and account unrestricted?"}
    BrowserAccount -->|No| Access["Access refused"]
    APIAccount -->|No| Access
    BrowserAccount -->|Yes| Admin
    APIAccount -->|Yes| Admin{"Selected account is a soft-delete administrator?"}
    Admin -->|No| Forbidden["Receive 403"]
    Admin -->|Yes| List["View deleted accounts newest first"]
    List -->|Browser| Page["See emails, dates and restore controls or the empty message"]
    List -->|API| Records["Receive account records or an empty array"]
```

## Code flow

```mermaid
flowchart TD
    Browser["GET /admin/deleted-users"] --> Kit{"Inertia React starter?"}
    Kit -->|No| BrowserAuth["Browser example auth uses web_effective after Masquerade context"]
    Kit -->|Yes| S["Account Kit blocker, raw web auth and verifiedAccount"]
    S -->|Refused| Access
    S -->|Allowed| SA["DeletedUsersController.index calls bouncer.authorize manageDeletedUsers"]
    SA -->|Denied| Forbidden
    SA -->|Allowed| Query
    API["GET /api/v1/admin/deleted-users"] --> APIAuth["API auth uses resolveGuardName, then accountAccess checks Kit authentication.current"]
    BrowserAuth -->|Refused| Access["Return authentication or access failure"]
    APIAuth -->|Refused| Access
    BrowserAuth -->|Allowed| Admin
    APIAuth -->|Allowed| Admin["DeletedUsersController.index checks isSoftDeleteAdmin on auth.getUserOrFail"]
    Admin -->|Flag absent| Forbidden["Return 403"]
    Admin -->|Flag set| Query["User.onlyTrashed ordered by deleted_at descending"]
    Query -->|Hypermedia| Edge["Render pages/deleted_users with calendar dates"]
    Query -->|React, Vue or starter| Inertia["Render Inertia deleted_users with calendar dates"]
    Query -->|API| Records["Return array of id, email and deletedAt"]
```

**Code references:** [Hypermedia routes](../../apps/hypermedia/start/routes/admin.ts), [Hypermedia controller](../../apps/hypermedia/app/controllers/deleted_users_controller.ts), [Deleted-users view](../../apps/hypermedia/resources/views/pages/deleted_users.edge), [Administrator flag check](../../apps/hypermedia/app/services/soft_delete_admins.ts), [API routes](../../apps/api/start/routes/admin.ts), [API controller](../../apps/api/app/controllers/deleted_users_controller.ts), [API administrator flag check](../../apps/api/app/services/soft_delete_admins.ts), [API credential gate](../../apps/api/app/middleware/account_access_middleware.ts), [API credential input](../../apps/api/app/services/account_input.ts), [Browser auth configuration](../../apps/hypermedia/config/auth.ts), [Browser Masquerade middleware](../../apps/hypermedia/start/kernel.ts), [Inertia React routes](../../apps/inertia-react/start/routes/admin.ts), [Inertia Vue routes](../../apps/inertia-vue/start/routes/admin.ts), [Inertia React controller](../../apps/inertia-react/app/controllers/deleted_users_controller.ts), [Inertia Vue controller](../../apps/inertia-vue/app/controllers/deleted_users_controller.ts), [starter admin routes](../../starters/inertia-react/start/routes/admin.ts), [starter list controller](../../starters/inertia-react/app/controllers/deleted_users_controller.ts), [starter Bouncer ability](../../starters/inertia-react/app/abilities/main.ts), [starter deleted-accounts page](../../starters/inertia-react/inertia/pages/deleted_users.tsx), [starter session and permission tests](../../starters/inertia-react/tests/functional/soft_delete.spec.ts).
