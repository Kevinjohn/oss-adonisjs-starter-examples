# US-DELETE-01 — Delete the signed-in account

As a signed-in account owner, I want to soft-delete my account so that it no longer appears as active and my existing sign-ins end.

**Status:** Current.
**Access:** Authenticated raw account. The Account Kit blocker denies self-deletion during support mode. API also checks the current credential and account restriction with `accountAccess()`. Ownership rules apply to the deletion itself.
**Entry:** Browser kits: “Delete account” opens `GET /account/delete`, with confirmation at `POST /account/delete`. API: `DELETE /api/v1/account`.
**Documentation:** [Soft-delete account guide](../../docs/cookbook/soft-delete-with-account-kit.md#protect-self-deletion-routes).
**Source:** [Hypermedia deletion routes](../../apps/hypermedia/start/routes/admin.ts), [API deletion route](../../apps/api/start/routes/account.ts).
**Coverage:** [API deletion lifecycle](../../apps/api/tests/functional/account_kit_soft_delete.spec.ts), [API access gates](../../apps/api/tests/functional/account_deletion_access.spec.ts), [Hypermedia routes](../../apps/hypermedia/tests/functional/soft_delete.spec.ts), [React routes](../../apps/inertia-react/tests/functional/soft_delete.spec.ts), [Vue routes](../../apps/inertia-vue/tests/functional/soft_delete.spec.ts), and [Hypermedia browser journey](../../apps/hypermedia/tests/browser/soft_delete.spec.ts), [React browser journey](../../apps/inertia-react/tests/browser/soft_delete.spec.ts), [Vue browser journey](../../apps/inertia-vue/tests/browser/soft_delete.spec.ts).

## Acceptance criteria

- “Delete your account” shows the “Delete my account” button without a typed confirmation field. Leaving the page without submitting keeps the account active. The API has no body fields.
- Account Kit rechecks the credential inside the deletion transaction. The API uses bearer tokens by default. Its optional native web session is untracked by Account Kit and checked against the credential revision.
- The API refuses deletion by the final eligible instance owner. Another owner must have a current, active, unrestricted and admitted account. The API then removes the departing account’s admission record and clears references to it as an approver. In all four apps, Access Control refuses deletion by a team owner until ownership is transferred and removes memberships for other accounts.
- The app soft-deletes the user row. Account Kit advances the credential revision and invalidates registered browser sign-ins or API bearer tokens in the same transaction. If a transaction step fails, the changes roll back. Normal lookup excludes the deleted account, which cannot sign in until restored.
- In the Inertia React starter, a blocked last-owner HTML or Inertia submission returns to the confirmation page with **Transfer ownership of your teams before deleting your account.** A JSON submission still receives the Access Control conflict. Both keep the existing account and sign-in.
- After commit, the browser clears the current session transport and redirects to sign-in. The API returns `204 No Content` and also clears the current session transport in session mode. If post-commit transport cleanup fails, the account is already deleted and earlier credentials stay invalid.

## User flow

```mermaid
flowchart TD
    Browser["Open Delete account"] --> BrowserAccess{"Raw session valid and support mode off?"}
    BrowserAccess -->|No| Refusal["Access refused"]
    BrowserAccess -->|Yes| Confirm{"Submit Delete my account?"}
    Confirm -->|Leave| Cancel["Keep account active"]
    Confirm -->|Submit| Allowed
    API["Send DELETE /api/v1/account"] --> Allowed{"Current raw credential accepted and self-deletion allowed?"}
    Allowed -->|No| Refusal
    Allowed -->|Yes| Instance{"API caller is the final eligible instance owner?"}
    Instance -->|Yes| TransferInstance["Arrange another eligible instance owner before retrying"]
    Instance -->|No or browser| Team{"Caller owns a team?"}
    Team -->|Yes| TransferTeam["Transfer team ownership before retrying"]
    Team -->|No| Save{"Cleanup, deletion and sign-in invalidation commit?"}
    Save -->|No| Failure["Report failure and keep prior account state"]
    Save -->|Yes| Transport{"Browser or API?"}
    Transport -->|Browser| Login["Clear current session and open sign-in"]
    Transport -->|API| Done["Clear current session if used and return 204"]
    Transport -->|Cleanup fails after commit| Deleted["Report failure with account already deleted"]
```

## Code flow

```mermaid
flowchart TD
    Browser["GET or POST /account/delete"] --> BrowserAuth["Browser middleware: accountKitBlocker and raw web auth"]
    BrowserAuth -->|Refused| Refusal["Return authentication or support-mode refusal"]
    BrowserAuth -->|GET| Show["AccountDeletionController.show renders confirmation"]
    BrowserAuth -->|POST| CaptureWeb["AccountDeletionController.destroy captures web guard current()"]
    API["DELETE /api/v1/account"] --> APIAuth["API middleware: resolveGuardName auth, Account Kit blocker, accountAccess"]
    APIAuth -->|Refused| Refusal
    APIAuth -->|Allowed| CaptureAPI["AccountDeletionController.destroy captures token ID or web session revision via readAccountInput"]
    CaptureWeb --> Check
    CaptureAPI --> Check["Kit changeRestriction locks account and currentInTransaction rechecks credential"]
    Check -->|Valid| Instance{"API or browser?"}
    Instance -->|API| PrepAPI["prepareAccountDeletion runs InstanceOwnershipService.assertCanDelete, then withAdmissionCleanup before the Access Control owner check and membership removal"]
    Instance -->|Browser| PrepBrowser["prepareAccountDeletion calls Access Control to check team ownership and remove memberships"]
    PrepAPI -->|Final eligible instance owner or team owner| Rollback["Abort transaction and surface refusal or failure"]
    PrepBrowser -->|Team owner| TeamDenied{"Starter HTML or Inertia submission?"}
    TeamDenied -->|Yes| OwnerFlash["Transaction rolls back; AccountDeletionController.destroy flashes ownership recovery and redirects"]
    TeamDenied -->|No| Rollback
    PrepAPI -->|Cleaned up| Remove
    PrepBrowser -->|Cleaned up| Remove["Call User.findOrFail in transaction, then user.delete. Kit advances revision and invalidates credentials before commit"]
    Check -->|Invalid| Rollback
    Remove -->|Transaction failure| Rollback
    Remove -->|Committed| Response{"Configured transport?"}
    Response -->|Browser or API session| Cleanup["revokeCredential terminates current web session"]
    Response -->|API bearer| APIDone["Return response.noContent"]
    Cleanup -->|Browser success| BrowserDone["Redirect to session.create"]
    Cleanup -->|API session success| APIDone
    Cleanup -->|Cleanup fails| PostCommit["Surface error after deletion committed"]
```

**Code references:** Browser routes, confirmation and controller in [Hypermedia](../../apps/hypermedia/start/routes/admin.ts), [Hypermedia view](../../apps/hypermedia/resources/views/pages/account/delete.edge), [Hypermedia controller](../../apps/hypermedia/app/controllers/account_deletion_controller.ts), [React routes](../../apps/inertia-react/start/routes/admin.ts), [React page](../../apps/inertia-react/inertia/pages/account/delete.tsx), [React controller](../../apps/inertia-react/app/controllers/account_deletion_controller.ts), [Vue routes](../../apps/inertia-vue/start/routes/admin.ts), [Vue page](../../apps/inertia-vue/inertia/pages/account/delete.vue), and [Vue controller](../../apps/inertia-vue/app/controllers/account_deletion_controller.ts). API [routes](../../apps/api/start/routes/account.ts), [controller](../../apps/api/app/controllers/account_deletion_controller.ts), [access gate](../../apps/api/app/middleware/account_access_middleware.ts), [credential input](../../apps/api/app/services/account_input.ts), [session adapter](../../apps/api/app/services/account_kit_guards.ts), [instance ownership guard](../../apps/api/app/services/instance_ownership_service.ts), and [User model](../../apps/api/app/models/user.ts). Deletion configuration in [API](../../apps/api/config/account_kit.ts), [Hypermedia](../../apps/hypermedia/config/account_kit.ts), [React](../../apps/inertia-react/config/account_kit.ts) and [Vue](../../apps/inertia-vue/config/account_kit.ts), [starter deletion route](../../starters/inertia-react/start/routes/admin.ts), [starter deletion controller](../../starters/inertia-react/app/controllers/account_deletion_controller.ts), [starter last-owner coverage](../../starters/inertia-react/tests/functional/soft_delete.spec.ts).
