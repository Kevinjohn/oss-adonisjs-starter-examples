# US-API-23 — Try a sensitive action during support mode

As an API caller, I want to try a protected sample action so that I can see when Masquerade blocks sensitive work.

**Status:** Current in the API sample; source-reviewed.
**Access:** Admitted API actor with a bearer token carrying the `masquerade` ability. The sample is mounted in access-token mode and uses `api_effective`. The POST also needs current Masquerade context.
**Entry:** Read `GET /masquerade` with the raw bearer credential, then send `POST /api/v1/masquerade/sensitive` with its current `X-Masquerade-Context`.
**Documentation:** [API app guide](../../apps/api/README.md#api).
**Source:** [Masquerade sample route and sensitive marker](../../apps/api/start/masquerade_routes.ts), [Context middleware](https://github.com/Kevinjohn/oss-adonisjs-masquerade/blob/v0.13.0/src/http/context_middleware.ts).
**Coverage:** [Masquerade functional tests](../../apps/api/tests/functional/masquerade.spec.ts).
**Verification:** The API Masquerade journey runs in the app acceptance suite; see the [released integration verification record](../REFERENCE.md#released-integration-verification).

## Acceptance criteria

- [Raw `GET /masquerade`](../support/us-masq-05-read-support-mode-status.md) provides the current context. The effective-identity GET in [US-API-22](us-api-22-read-masquerade-sample.md) does not provide this token.
- Send the current context in the `X-Masquerade-Context` header or the `_masqueradeContext` field of a parsed JSON or form body, including while idle.
- Missing or malformed context returns HTTP 428 `E_MASQUERADE_CONTEXT_REQUIRED`. A stale token or conflicting header and body values return HTTP 409 `E_MASQUERADE_CONTEXT_CHANGED`.
- The route's `sensitive()` marker blocks the action whenever support mode is active, including edit mode with valid context. Only an admitted idle state with current context reaches the handler and returns `{ allowed: true }`.
- The API checks the raw bearer actor’s Account Admission before Masquerade reads the mode. Revoked admission returns HTTP 403 `E_ACCOUNT_KIT_ADMISSION_REQUIRED` and leaves the mode unchanged. Masquerade then checks the token’s `masquerade` ability before reading the mode.
- Masquerade admission can expire or invalidate a mode and refuse the triggering request. The caller must refresh the raw control status before retrying.

## User flow

```mermaid
flowchart TD
    A["Read raw Masquerade status with GET /masquerade"] --> P{"Status request succeeds?"}
    P -->|No| Q["Read refusal and resolve it before retrying status"]
    P -->|Yes| B["Copy its current context"]
    B --> C["POST with context in X-Masquerade-Context or the request body"]
    C --> R{"Bearer actor admitted?"}
    R -->|No| S["Receive authentication or Account Admission refusal"]
    R -->|Yes| D{"Token ability, mode and current context accepted?"}
    D -->|No| E["Receive Masquerade refusal"]
    D -->|Yes| F{"Support mode active?"}
    F -->|Yes| G["Receive sensitive-action refusal, including in edit mode"]
    F -->|No| H["Receive allowed true"]
```

## Code flow

Scope: the mounted sensitive sample route and its prerequisite context from [US-MASQ-05’s raw status flow](../support/us-masq-05-read-support-mode-status.md#code-flow).

```mermaid
flowchart TD
    A["GET /masquerade through US-MASQ-05 raw status flow"] --> P{"Raw status returns current context?"}
    P -->|No| Q["No context available from status"]
    P -->|Yes| C["POST /api/v1/masquerade/sensitive"]
    C --> R{"Actor admission middleware accepts raw api bearer?"}
    R -->|No| S["Refuse before reading or changing the mode"]
    R -->|Yes| D["masqueradeContext calls runtime.admit"]
    D --> T{"Raw adapter accepts bearer and masquerade ability?"}
    T -->|No| U["Refuse before mode read"]
    T -->|Yes| E{"Mode admission succeeds?"}
    E -->|No| F["Refuse request after possible clearing of expired or invalid mode"]
    E -->|Yes| G{"Header and parsed _masqueradeContext conflict?"}
    G -->|Yes| I["409 E_MASQUERADE_CONTEXT_CHANGED"]
    G -->|No| H{"Selected header or body token is current?"}
    H -->|Missing or malformed| M["428 E_MASQUERADE_CONTEXT_REQUIRED"]
    H -->|Stale| I
    H -->|Yes| J{"Active mode and sensitive marker?"}
    J -->|Yes| K["Throw E_MASQUERADE_ACTION_BLOCKED"]
    J -->|No, idle| L["Named auth authenticates api_effective and handler returns allowed true"]
```

**Code references:** [API actor admission middleware](../../apps/api/app/middleware/account_kit_actor_admission_middleware.ts), [Raw control mount and sample marker](../../apps/api/start/masquerade_routes.ts), [Context middleware](https://github.com/Kevinjohn/oss-adonisjs-masquerade/blob/v0.13.0/src/http/context_middleware.ts), [API body parser](../../apps/api/config/bodyparser.ts), [Enforcement configuration](../../apps/api/config/masquerade.ts), [Context middleware kernel order](../../apps/api/start/kernel.ts), [API Masquerade tests](../../apps/api/tests/functional/masquerade.spec.ts).
