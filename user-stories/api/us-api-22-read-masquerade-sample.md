# US-API-22 — Read the effective account

As an API caller, I want to inspect the effective account so that I can see which account a business request will use.

**Status:** Current in the API sample; source-reviewed.
**Access:** Admitted API actor with a bearer token carrying the `masquerade` ability. The sample is mounted in access-token mode and uses `api_effective`.
**Entry:** `GET /api/v1/masquerade/account`.
**Documentation:** [API app guide](../../apps/api/README.md#api).
**Source:** [Masquerade sample routes](../../apps/api/start/masquerade_routes.ts), [Context middleware](https://github.com/Kevinjohn/oss-adonisjs-masquerade/blob/v0.13.0/src/http/context_middleware.ts).
**Coverage:** [Masquerade functional tests](../../apps/api/tests/functional/masquerade.spec.ts).
**Verification:** The API Masquerade journey runs in the app acceptance suite; see the [released integration verification record](../REFERENCE.md#released-integration-verification).

## Acceptance criteria

- There is no editable input. The route returns the effective account ID and email: the actor while idle or the target during a valid active mode. It does not return a context token.
- The API checks the raw bearer actor’s Account Admission before Masquerade reads the mode. Revoked admission returns HTTP 403 `E_ACCOUNT_KIT_ADMISSION_REQUIRED` and leaves the mode unchanged. Masquerade then checks the token’s `masquerade` ability before reading the mode.
- Masquerade admission may expire or invalidate an active mode and refuse the triggering request. The caller can refresh status after a refusal; the request does not retry under the actor identity.
- A plain GET needs no context. If the caller supplies a context header, it must be current. Masquerade controls use the separate raw-bearer `api` guard.

## User flow

```mermaid
flowchart TD
    A["Request effective account with bearer token"] --> B{"Bearer actor admitted?"}
    B -->|No| C["Receive authentication or Account Admission refusal"]
    B -->|Yes| E{"Token ability, mode and any supplied context accepted?"}
    E -->|No| F["Receive Masquerade refusal"]
    E -->|Yes| D["Receive actor or target ID and email without a context token"]
```

## Code flow

Scope: the mounted effective-identity business route and its admission middleware.

```mermaid
flowchart TD
    A["GET /api/v1/masquerade/account"] --> J{"Actor admission middleware accepts raw api bearer?"}
    J -->|No| K["Refuse before reading or changing the mode"]
    J -->|Yes| B["masqueradeContext calls runtime.admit"]
    B --> L{"Raw adapter accepts bearer and masquerade ability?"}
    L -->|No| M["Refuse before mode read"]
    L -->|Yes| C{"Mode admission succeeds?"}
    C -->|No| D["Refuse request after possible clearing of expired or invalid mode"]
    C -->|Yes| H{"If supplied, is the context current?"}
    H -->|No| I["Refuse stale context"]
    H -->|Yes or omitted| E["auth middleware authenticates api_effective"]
    E --> F["Handler reads auth.getUserOrFail"]
    F --> G["Return effective account ID and email"]
```

**Code references:** [API actor admission middleware](../../apps/api/app/middleware/account_kit_actor_admission_middleware.ts), [Mounted sample and context integration](../../apps/api/start/masquerade_routes.ts), [Context middleware](https://github.com/Kevinjohn/oss-adonisjs-masquerade/blob/v0.13.0/src/http/context_middleware.ts), [Context middleware kernel order](../../apps/api/start/kernel.ts), [API Masquerade tests](../../apps/api/tests/functional/masquerade.spec.ts).
