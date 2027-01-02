# US-API-18 — Reject account admission

As an admitted API instance owner, I want to reject a selected account's admission so that I can record that approval has been refused.

**Status:** Current under the stated kit and configuration conditions; source-reviewed availability.
**Access:** Raw authenticated admitted actor. The route requires an admitted account; the package rechecks the actor's current session or access-token credential under transaction locks, requires the configured instance-owner `authorize.decide` policy, and refuses self-rejection. Team ownership alone is insufficient.
**Entry:** `POST /api/v1/account/admissions/:id/reject`.
**Documentation:** [API app instructions](../../apps/api/README.md#account-admission).
**Source:** [API routes](../../apps/api/start/routes/account.ts), [AdmissionsController](../../apps/api/app/controllers/admissions_controller.ts).
**Coverage:** [Existing scenario source](../../apps/api/tests/functional/admission.spec.ts).

## Acceptance criteria

- `id` must be a canonical positive decimal safe-integer user ID, with source spelling no longer than 64 characters. The request supplies no actor ID or approval status body. `AdmissionsController.reject` obtains a credential-backed actor through `readAdmissionActor`; `AdmissionDecisionService.apply` validates the target and calls `admission.reject({ ...actor, userId })`, which rechecks the live credential in the decision transaction.
- This changes the approval component only. The subject can still reach its admission status/request routes; protected reports require the full current admission decision.
- Invalid ID, stale credential, owner-policy refusal, self-rejection or invalid package transition is refused. After the decision commits, the configured admission `onEvent` callback attempts to record an audit event. If the audit write or transaction cleanup fails after commit, the API can return HTTP 500 `E_ACCOUNT_KIT_POST_COMMIT` even though rejection is stored; check the admission list and audit log before retrying. No user email is sent.

## User flow

```mermaid
flowchart TD
    A["Instance owner selects account to reject"] --> B{"Actor and target decision accepted?"}
    B -->|No| C["Receive refusal"]
    B -->|Yes| D["Rejection commits"]
    D --> E{"API acknowledgement returned?"}
    E -->|Yes| F["Receive target userId and rejected approval status"]
    E -->|Post-commit error| G["Check the admission list and audit log before retrying"]
    F --> H["Subject reads status; protected data evaluates complete admission"]
```

## Code flow

Scope: API route and controller through the Account Admission service boundary; the package owns its records and the handler maps the result.

```mermaid
flowchart TD
    A["admittedAccount middleware checks request account"] --> B["AdmissionsController.reject"]
    B --> C["readAdmissionActor captures raw account and credential"]
    C --> D{"AdmissionDecisionService.apply accepts route ID?"}
    D -->|No| E["Return 422 invalid input"]
    D -->|Yes| F["admission.reject passes actor credential callback and target"]
    F --> G["decideAdmission locks actor and target"]
    G --> H{"Live credential recheck succeeds?"}
    H -->|No| I["Refuse before decision write"]
    H -->|Yes| J{"Actor, owner policy, subject and pending-state transition accepted?"}
    J -->|No| I
    J -->|Yes| K["applyTransition writes rejection and transaction commits"]
    K --> P["withAdmissionNotification calls onEvent even after a confirmed commit with a cleanup fault"]
    P --> L{"Both auditLog.record and transaction cleanup succeeded?"}
    L -->|No| M["Map E_ADMISSION_POST_COMMIT to HTTP 500 E_ACCOUNT_KIT_POST_COMMIT. The rejection remains stored"]
    L -->|Yes| N["Return userId and approval"]
```

**Code references:** [API routes](../../apps/api/start/routes/account.ts), [AdmissionsController](../../apps/api/app/controllers/admissions_controller.ts), [AdmissionActorInput construction](../../apps/api/app/services/admission_actor.ts), [Decision service](../../apps/api/app/services/admission_decision_service.ts), [Admission configuration](../../apps/api/config/admission.ts), [Owner authorization](../../apps/api/app/services/account_kit_authorization.ts), [Admitted route gate](../../apps/api/app/middleware/admitted_account_middleware.ts), [API error mapping](../../apps/api/app/exceptions/handler.ts), [Account Admission decision transaction](https://github.com/Kevinjohn/oss-adonisjs-account-admission/blob/v0.13.1/src/decisions.ts), [post-commit notification handling](https://github.com/Kevinjohn/oss-adonisjs-account-admission/blob/v0.13.1/src/notifications.ts).
