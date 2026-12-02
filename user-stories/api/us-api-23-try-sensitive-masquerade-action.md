# US-API-23 — Try a sensitive action during support mode

As an API caller, I want to try a protected sample action so that I can see when Masquerade blocks sensitive work.

**Status:** Current in the API sample; source-reviewed, not runtime-tested here.
**Access:** Authenticated API effective account with a current Masquerade context. The sample is mounted in access-token mode and uses `api_effective`. Reading the context through the raw status route requires the `masquerade` ability.
**Entry:** Read `GET /masquerade` with the raw bearer credential, then send `POST /api/v1/masquerade/sensitive` with its current `X-Masquerade-Context`.
**Documentation:** [API app guide](../../apps/api/README.md#api).
**Source:** [Masquerade sample route and sensitive marker](../../apps/api/start/masquerade_routes.ts), [Context middleware](https://github.com/Kevinjohn/oss-adonisjs-masquerade/blob/v0.12.2/src/http/context_middleware.ts).
**Coverage:** [Masquerade functional tests](../../apps/api/tests/functional/masquerade.spec.ts).

## Acceptance criteria

- [Raw `GET /masquerade`](../support/us-masq-05-read-support-mode-status.md) provides the current context. The effective-identity GET in [US-API-22](us-api-22-read-masquerade-sample.md) does not provide this token.
- The sensitive POST requires the current context header even while idle. Missing or stale context is refused.
- The route's `sensitive()` marker blocks the action whenever support mode is active, including edit mode with valid context. Only an admitted idle state with current context reaches the handler and returns `{ allowed: true }`.
- Admission can expire or invalidate a mode and refuse the triggering request. The caller must refresh the raw control status before retrying.

## User flow

```mermaid
flowchart TD
    A["Read raw Masquerade status with GET /masquerade"] --> P{"Status request succeeds?"}
    P -->|No| Q["Read refusal and resolve it before retrying status"]
    P -->|Yes| B["Copy its current context"]
    B --> C["POST sensitive action with X-Masquerade-Context"]
    C --> D{"Admission and current context accepted?"}
    D -->|No| E["Receive authentication, admission or stale-context refusal"]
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
    C --> D["masqueradeContext calls runtime.admit"]
    D --> E{"Admission succeeds?"}
    E -->|No| F["Refuse request; admission may clear expired or invalid mode"]
    E -->|Yes| G["Require current X-Masquerade-Context"]
    G --> H{"Context matches?"}
    H -->|No| I["Refuse missing or stale context"]
    H -->|Yes| J{"Active mode and sensitive marker?"}
    J -->|Yes| K["Throw E_MASQUERADE_ACTION_BLOCKED"]
    J -->|No: idle| L["api_effective handler returns allowed true"]
```

**Code references:** [Raw control mount and sample marker](../../apps/api/start/masquerade_routes.ts), [Context middleware](https://github.com/Kevinjohn/oss-adonisjs-masquerade/blob/v0.12.2/src/http/context_middleware.ts), [Enforcement configuration](../../apps/api/config/masquerade.ts), [Context middleware kernel order](../../apps/api/start/kernel.ts), [API Masquerade tests](../../apps/api/tests/functional/masquerade.spec.ts).
