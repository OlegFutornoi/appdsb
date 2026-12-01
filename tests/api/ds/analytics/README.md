# DS Product Analytics Sessions API Tests (`#23465` BE / `#23500` Mobile)

> **Source of Truth:** Redmine [#23465](https://redmine.eco-n-tech.co.uk/issues/23465) (BE) & [#23500](https://redmine.eco-n-tech.co.uk/issues/23500) (Mobile) — all specs are `@mutating` (auto-blocked on `prod`).
> **Env Prerequisites:** Requires `ADMIN_API_URL`, `DS_CONTRACTOR_PHONE/OTP`, `DS_CONTRACTOR_2_PHONE/OTP`, plus `DJANGO_ADMIN_URL/USER/PASSWORD` (for `last_version` DB verification in `004`/`009` and cancelled-order teardown in `010`).

## Run Commands

| Scenario                                  | Command                                                                                                         |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| All DS Analytics API tests (dev)          | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics`                                              |
| Fast smoke batch & dedup checks (dev)     | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics --tag=@smoke`                                 |
| Positive ingestion & contract suite (dev) | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics/session-analytics.positive.api.spec.ts`       |
| Shift apply & lifecycle hooks (dev)       | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics/session-apply-analytics.positive.api.spec.ts` |
| Negative, BVA & rate-limit suite (dev)    | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics/session-analytics.negative.api.spec.ts`       |

## Coverage

- **`session-analytics.positive.api.spec.ts`** (`@ds_api @smoke/@regression @positive @mutating @orders`):
    - `[API-ANALYTICS-001]` Valid 7-table batch (`install_session`, `session_onboarding`, `session_search`, `session_search_action`, `session_jdp`, `session_jdp_action`, `session_action`) with optional headers (`X-AppsFlyer-ID`, `Authorization`).
    - `[API-ANALYTICS-002]` Same-second distinct `event_id` preservation (including `click_input_keyword` with `data: null`, two `action_type=8` Apply success, two `action_type=4` Click shift), cross-request retry idempotency, and per-event rejection in mixed batches.
    - `[API-ANALYTICS-004]` `install_session` lifecycle (start, end upsert, second end update, late recovery, source/UTM variants) + `analytics_user_installs.last_version` persistence verified via Django Admin.
    - `[API-ANALYTICS-005]` All 20 `session_onboarding` steps (`Show=1` + `Finish=2` + `data.value`) across `Onboarding`, `Serp`, `Map`, `JDP` + retry deduplication.
    - `[API-ANALYTICS-006]` Full `session_search` (`serp`/`map`, `0` results, error/`null`), all 8 `session_search_action` types (incl. `click_on_map` `data.order_id`), `session_jdp` (incl. bit `16` direct open), all 10 `session_jdp_action` types, and `search_id`/`jdp_id` retry idempotency.
    - `[API-ANALYTICS-007]` All 4 `session_action` bottom tab types + `action_id` PK retry idempotency.
    - `[API-ANALYTICS-008]` Exact maximum batch size boundary (`50` events).
- **`session-apply-analytics.positive.api.spec.ts`** (`@ds_api @regression @positive @mutating @orders`):
    - `[API-ANALYTICS-009]` Multi-shift `POST /v1/orders/contractor/shifts/apply/` with `jdp_id` + `X-Session-ID` + bumped `X-App-Version`: verifies `detail` preserved, per-shift `applies[{shift_id, apply_id}]`, immediate `analytics_user_installs.last_version` update on non-analytics request, and same-second `action_type=8` ingestion.
    - `[API-ANALYTICS-010]` Backward-compatible apply without `jdp_id` + CRM order deactivation (`cancelled`) triggering contractor shift transition (`session_apply_status` hook) with full `CleanupRegistry` teardown.
- **`session-analytics.negative.api.spec.ts`** (`@ds_api @regression @negative @boundary @security @mutating @auth`):
    - `[API-ANALYTICS-003]` Missing/SQLi `X-Install-ID` (`400`), batch size `51` overflow (`400`/`422`), and expired-JWT tolerance (`200`/`201`) with zero server info leaks.
    - `[API-ANALYTICS-012]` Duplicate `event_id` within the same batch rejected per-item (`index` + `errors.event_id`) and BE-only/unknown tables (`session_apply`, `session_apply_status`, `nonexistent_table`) rejected individually while valid sibling events succeed.
    - `[API-ANALYTICS-013]` Empty/missing `events` envelope (`400`) and 9 single-fault invalid enum/range/UUID/date cases checked against exact `errors` keys.
    - `[API-ANALYTICS-014]` Per-install `30 req/min` rate limit (`429`) without blocking an independent `X-Install-ID`.
