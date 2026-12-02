# US-API-22 — Read the effective account

As an API caller, I want to inspect the effective account so that I can see which account a business request will use.

**Status:** Current in the API sample; source-reviewed, not runtime-tested here.
**Access:** Authenticated API effective account. The sample is mounted in access-token mode and uses `api_effective`.
**Entry:** `GET /api/v1/masquerade/account`.
**Documentation:** [API app guide](../../apps/api/README.md#api).
**Source:** [Masquerade sample routes](../../apps/api/start/masquerade_routes.ts), [Context middleware](https://github.com/Kevinjohn/oss-adonisjs-masquerade/blob/v0.12.2/src/http/context_middleware.ts).
**Coverage:** [Masquerade functional tests](../../apps/api/tests/functional/masquerade.spec.ts).

## Acceptance criteria

- There is no editable input. The route returns the effective account ID and email: the actor while idle or the target during a valid active mode. It does not return a context token.
- Admission may expire or invalidate an active mode and refuse the triggering request. The caller can refresh status after a refusal; the request does not retry under the actor identity.
- A plain GET needs no context. If the caller supplies a context header, it must be current. Masquerade controls use the separate raw-bearer `api` guard.

## User flow

```mermaid
flowchart TD
    A["Request effective account"] --> B{"Authenticated and admitted?"}
    B -->|No| C["Receive authentication or mode-context refusal"]
    B -->|Yes| D["Receive actor or target ID and email; no context token"]
```

## Code flow

Scope: the mounted effective-identity business route and its admission middleware.

```mermaid
flowchart TD
    A["GET /api/v1/masquerade/account"] --> B["masqueradeContext calls runtime.admit"]
    B --> C{"Admission succeeds?"}
    C -->|No| D["Refuse request; admission may clear expired or invalid mode"]
    C -->|Yes| H{"If supplied, is the context current?"}
    H -->|No| I["Refuse stale context"]
    H -->|Yes or omitted| E["auth middleware authenticates api_effective"]
    E --> F["Handler reads auth.getUserOrFail"]
    F --> G["Return effective account ID and email"]
```

**Code references:** [Mounted sample and context integration](../../apps/api/start/masquerade_routes.ts), [Context middleware](https://github.com/Kevinjohn/oss-adonisjs-masquerade/blob/v0.12.2/src/http/context_middleware.ts), [Context middleware kernel order](../../apps/api/start/kernel.ts), [API Masquerade tests](../../apps/api/tests/functional/masquerade.spec.ts).
