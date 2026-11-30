# DS Mobile Analytics Sessions API Tests (`#23500` / `#23465`)

## Run Commands

| Scenario                             | Command                                                                                                |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Positive batch & deduplication (dev) | `npm run run:tests -- api --env=dev --spec=tests/api/analytics/session-analytics.positive.api.spec.ts` |
| Negative & boundary checks (dev)     | `npm run run:tests -- api --env=dev --spec=tests/api/analytics/session-analytics.negative.api.spec.ts` |
| All DS Analytics API tests           | `npm run run:tests -- api --env=dev --spec=tests/api/analytics`                                        |

## Coverage

- **`session-analytics.positive.api.spec.ts`**:
    - `[API-ANALYTICS-001]` Verifies `POST /v1/analytics/sessions/events/` accepts a multi-table batch (`session_onboarding`, `session_search`, `session_search_action`, `session_jdp`, `session_jdp_action`, `session_action`).
    - `[API-ANALYTICS-002]` Verifies same-second distinct `event_id` preservation, `event_id` retry idempotency, and per-event `rejected` isolation on mixed batches.
- **`session-analytics.negative.api.spec.ts`**:
    - `[API-ANALYTICS-003]` Verifies missing/malformed `X-Install-ID` (`400`), batch size `>50` limit (`400`/`422`), and expired-JWT tolerance (`200`/`201`) without `5xx` leaks.
