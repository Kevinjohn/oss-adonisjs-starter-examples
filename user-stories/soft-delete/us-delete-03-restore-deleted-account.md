# US-DELETE-03 — Restore a deleted account

As a configured soft-delete administrator, I want to restore a selected deleted account so that it can be found by normal account lookup again.

**Status:** Current.
**Access:** The Inertia React starter requires a confirmed raw `web` account outside masquerade and checks the `manageDeletedUsers` Bouncer ability. The browser examples check the effective session account after Masquerade permits the request. The restore route has no `allowMutation()` marker, so active Masquerade blocks the mutation. API checks the configured raw account after `accountAccess()`. The selected caller must have `is_soft_delete_admin` set to true, and the target must be soft-deleted.
**Entry:** Browser kits: submit `Restore <email>` to `POST /admin/deleted-users/:id/restore`; API: `POST /api/v1/admin/deleted-users/:id/restore`.
**Documentation:** [Soft-delete administration guide](../../docs/cookbook/soft-delete-with-account-kit.md#expose-deleted-account-administration).
**Source:** [Hypermedia admin routes](../../apps/hypermedia/start/routes/admin.ts), [API admin routes](../../apps/api/start/routes/admin.ts).
**Coverage:** [API HTTP routes](../../apps/api/tests/functional/soft_delete.spec.ts), [API access gates](../../apps/api/tests/functional/account_deletion_access.spec.ts), [API credential lifecycle](../../apps/api/tests/functional/account_kit_soft_delete.spec.ts), [Hypermedia routes](../../apps/hypermedia/tests/functional/soft_delete.spec.ts), [React routes](../../apps/inertia-react/tests/functional/soft_delete.spec.ts), [Vue routes](../../apps/inertia-vue/tests/functional/soft_delete.spec.ts), and [Hypermedia browser journey](../../apps/hypermedia/tests/browser/soft_delete.spec.ts), [React browser journey](../../apps/inertia-react/tests/browser/soft_delete.spec.ts), [Vue browser journey](../../apps/inertia-vue/tests/browser/soft_delete.spec.ts).

## Acceptance criteria

- There are no editable fields. The `Restore <email>` button selects an account from the deleted list. The API takes the account ID in the route and has no body fields.
- The starter blocks active masquerade before its administrator check. Other browser kit routes refuse the unmarked mutation before checking the effective administrator. API uses the selected raw bearer or native web session guard and rejects invalid or restricted credentials through `accountAccess()` before checking the administrator flag.
- A refused starter form redirects back with **Only a soft delete administrator can manage deleted accounts** and leaves the target deleted. In the example API, a caller passing route gates but lacking the flag receives `403`. A missing or active target is outside the deleted-account lookup and returns `404`.
- The browser examples' restore form sends the context token its page was rendered with. A missing (428) or stale (409) token leaves the account deleted. A missing token returns to the list with **This page was out of date, so your change was not saved. Review the page and try again.** A stale token opens the dashboard with **This page was out of date because masquerade started or ended, so your change was not saved. Reopen the page to try again.**
- On success the browser flashes `<email> is restored.` and returns to the list. API returns `id` and `email`.
- Normal queries can find the restored account again. The profile and password are retained. Earlier bearer tokens and session cookies stay invalid. The user must sign in again, and any removed memberships or admission evidence must be granted again where required by app policy.

## User flow

```mermaid
flowchart TD
    Browser["Select Restore for a deleted account"] --> Masquerade{"Browser support mode active?"}
    Masquerade -->|Yes| Stop["Restore refused; exit support mode before retrying"]
    Masquerade -->|No| BrowserAuth{"Session accepted for this app and page?"}
    API["POST /api/v1/admin/deleted-users/:id/restore"] --> APIAuth{"Current raw API credential accepted and account unrestricted?"}
    BrowserAuth -->|No| Access["Access refused"]
    APIAuth -->|No| Access
    BrowserAuth -->|Yes| Admin
    APIAuth -->|Yes| Admin{"Selected account is a soft-delete administrator?"}
    Admin -->|No| Forbidden["See the form refusal or receive a forbidden response"]
    Admin -->|Yes| Target{"Target still in the deleted-account list?"}
    Target -->|No| Missing["Receive 404"]
    Target -->|Yes| Restore["Restore account"]
    Restore -->|Browser| BrowserDone["See restoration notice and return to the list"]
    Restore -->|API| APIDone["Receive restored account ID and email"]
    Restore --> Later["Account holder signs in again and follows app access policy"]
```

## Code flow

```mermaid
flowchart TD
    Browser["POST /admin/deleted-users/:id/restore"] --> Kit{"Inertia React starter?"}
    Kit -->|Yes| S["Account Kit blocker, raw web auth and verifiedAccount"]
    S -->|Refused| Access
    S -->|Allowed| SV["UserRestorationsController.store validates params and authorizes manageDeletedUsers"]
    SV -->|Form authorization denied| SB["Bouncer redirects back with the refusal flash"]
    SV -->|Allowed| Query
    Kit -->|No| Context{"masqueradeContext: active mode on an unmarked mutation?"}
    Context -->|Yes| Block["Refuse before DeletedUsersController.restore"]
    Context -->|No| BrowserAuth["Browser auth uses web_effective"]
    API["POST /api/v1/admin/deleted-users/:id/restore"] --> APIAuth["API auth uses resolveGuardName, then accountAccess checks Kit authentication.current"]
    BrowserAuth -->|Refused| Access["Return authentication or access failure"]
    APIAuth -->|Refused| Access
    BrowserAuth -->|Allowed| Admin
    APIAuth -->|Allowed| Admin["DeletedUsersController.restore checks isSoftDeleteAdmin on auth.getUserOrFail"]
    Admin -->|Flag absent| Forbidden["Return 403"]
    Admin -->|Flag set| Query["User.onlyTrashed filters by params.id and calls firstOrFail"]
    Query -->|Missing or active| Missing["Return 404"]
    Query -->|Found| Restore["Call user.restore"]
    Restore -->|Browser| BrowserDone["Flash success and redirect to deleted_users.index"]
    Restore -->|API| APIDone["Return id and email"]
```

**Code references:** [Hypermedia routes](../../apps/hypermedia/start/routes/admin.ts), [Deleted-users view and button](../../apps/hypermedia/resources/views/pages/deleted_users.edge), [Hypermedia controller](../../apps/hypermedia/app/controllers/deleted_users_controller.ts), [Hypermedia administrator flag check](../../apps/hypermedia/app/services/soft_delete_admins.ts), [API routes](../../apps/api/start/routes/admin.ts), [API controller](../../apps/api/app/controllers/deleted_users_controller.ts), [API administrator flag check](../../apps/api/app/services/soft_delete_admins.ts), [User soft-delete model](../../apps/api/app/models/user.ts), [API credential gate](../../apps/api/app/middleware/account_access_middleware.ts), [API credential input](../../apps/api/app/services/account_input.ts), [Browser auth configuration](../../apps/hypermedia/config/auth.ts), [Browser Masquerade middleware](../../apps/hypermedia/start/kernel.ts), [Inertia React routes](../../apps/inertia-react/start/routes/admin.ts), [Inertia Vue routes](../../apps/inertia-vue/start/routes/admin.ts), [Inertia React controller](../../apps/inertia-react/app/controllers/deleted_users_controller.ts), [Inertia Vue controller](../../apps/inertia-vue/app/controllers/deleted_users_controller.ts), [starter route](../../starters/inertia-react/start/routes/admin.ts), [starter restoration action](../../starters/inertia-react/app/controllers/user_restorations_controller.ts), [starter Bouncer ability](../../starters/inertia-react/app/abilities/main.ts), [starter restore form](../../starters/inertia-react/inertia/pages/deleted_users.tsx), [starter refusal and restoration tests](../../starters/inertia-react/tests/functional/soft_delete.spec.ts).
