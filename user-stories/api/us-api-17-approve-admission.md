# US-API-17 — Approve account admission

As an admitted API instance owner, I want to approve a selected account's admission so that I can allow the approval requirement to become satisfied.

**Status:** Current under the stated kit and configuration conditions; source-reviewed availability.
**Access:** Raw authenticated admitted actor. The route requires an admitted account; the package rechecks the actor's current session or access-token credential under transaction locks, requires the configured instance-owner `authorize.decide` policy, and refuses self-approval. Team ownership alone is insufficient.
**Entry:** `POST /api/v1/account/admissions/:id/approve`.
**Documentation:** [API app instructions](../../apps/api/README.md#account-admission).
**Source:** [API routes](../../apps/api/start/routes/account.ts), [AdmissionsController](../../apps/api/app/controllers/admissions_controller.ts).
**Coverage:** [Existing scenario source](../../apps/api/tests/functional/admission.spec.ts).

## Acceptance criteria

- `id` must be a canonical positive decimal safe-integer user ID, with source spelling no longer than 64 characters. The request supplies no actor ID or approval status body.
- `AdmissionsController.approve` reads an `AdmissionActorInput` from the raw auth/session context through `readAdmissionActor`, then passes that credential-backed actor and route ID to `AdmissionDecisionService.apply`. The service validates the target and calls `admission.approve({ ...actor, userId })`; the actor's `current({ trx })` rechecks the live session/token inside the decision transaction.
- This changes the approval component only. Approval alone does not satisfy invitation/domain requirements.
- Invalid ID, stale credential, owner-policy refusal, self-approval or invalid package transition is refused. After the decision commits, the configured admission `onEvent` callback attempts to record an audit event. If the audit write or transaction cleanup fails after commit, the API can return HTTP 500 `E_ACCOUNT_KIT_POST_COMMIT` even though approval is stored; check the admission list and audit log before retrying. No user email is sent.

## User flow

```mermaid
flowchart TD
    A["Instance owner selects account to approve"] --> B{"Actor and target decision accepted?"}
    B -->|No| C["Receive refusal; approval does not change"]
    B -->|Yes| D["Approval commits"]
    D --> E{"API acknowledgement returned?"}
    E -->|Yes| F["Receive target userId and approval"]
    E -->|Post-commit error| G["Check the admission list and audit log before retrying"]
    F --> H["Subject reads status; protected data evaluates complete admission"]
```

## Code flow

Scope: API route and controller through the Account Admission service boundary; the package owns its records and the handler maps the result.

```mermaid
flowchart TD
    A["admittedAccount middleware checks request account"] --> B["AdmissionsController.approve"]
    B --> C["readAdmissionActor captures raw account and credential"]
    C --> D{"AdmissionDecisionService.apply accepts route ID?"}
    D -->|No| E["Return 422 invalid input"]
    D -->|Yes| F["admission.approve passes actor credential callback and target"]
    F --> G["decideAdmission locks actor and target"]
    G --> H{"Live credential recheck succeeds?"}
    H -->|No| I["Refuse before decision write"]
    H -->|Yes| J{"Actor, owner policy, subject and approval transition accepted?"}
    J -->|No| I
    J -->|Yes| K["applyTransition writes approval and transaction commits"]
    K --> P["withAdmissionNotification calls onEvent even after a confirmed commit with a cleanup fault"]
    P --> L{"Both auditLog.record and transaction cleanup succeeded?"}
    L -->|No| M["Map E_ADMISSION_POST_COMMIT to HTTP 500 E_ACCOUNT_KIT_POST_COMMIT. The approval remains stored"]
    L -->|Yes| N["Return userId and approval"]
```

**Code references:** [API routes](../../apps/api/start/routes/account.ts), [AdmissionsController](../../apps/api/app/controllers/admissions_controller.ts), [AdmissionActorInput construction](../../apps/api/app/services/admission_actor.ts), [Decision service](../../apps/api/app/services/admission_decision_service.ts), [Admission configuration](../../apps/api/config/admission.ts), [Owner authorization](../../apps/api/app/services/account_kit_authorization.ts), [Admitted route gate](../../apps/api/app/middleware/admitted_account_middleware.ts), [API error mapping](../../apps/api/app/exceptions/handler.ts), [Account Admission decision transaction](https://github.com/Kevinjohn/oss-adonisjs-account-admission/blob/v0.13.0/src/decisions.ts), [post-commit notification handling](https://github.com/Kevinjohn/oss-adonisjs-account-admission/blob/v0.13.0/src/notifications.ts).
