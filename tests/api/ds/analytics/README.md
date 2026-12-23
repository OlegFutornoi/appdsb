# DS Product Analytics & Product Events API Tests (`#23465` / `#23500` / `#23541` / `#23713`)

> **Source of Truth:** Redmine [#23465](https://redmine.eco-n-tech.co.uk/issues/23465) (BE), [#23500](https://redmine.eco-n-tech.co.uk/issues/23500) (Mobile), [#23541](https://redmine.eco-n-tech.co.uk/issues/23541) (`first_feed_viewed` on deeplink onboarding), & [#23713](https://redmine.eco-n-tech.co.uk/issues/23713) (open analytics contract for new screens + server-side `session_jdp` bit `32`) — all specs are `@mutating` (auto-blocked on `prod`).
> **Env Prerequisites:** Requires `ADMIN_API_URL`, `DS_CONTRACTOR_PHONE/OTP`, `DS_CONTRACTOR_2_PHONE/OTP`, plus `DJANGO_ADMIN_URL/USER/PASSWORD` (for `last_version` DB verification in `004`/`009`, cancelled-order teardown in `010`, and `analytics_productevent` DB verification in `015`–`019`).

## Run Commands

| Scenario                                       | Command                                                                                                               |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| All DS Analytics API tests (dev)               | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics`                                                    |
| Fast smoke batch & dedup checks (dev)          | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics --tag=@smoke`                                       |
| Positive ingestion & contract suite (dev)      | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics/session-analytics.positive.api.spec.ts`             |
| Shift apply & lifecycle hooks (dev)            | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics/session-apply-analytics.positive.api.spec.ts`       |
| Negative, BVA & rate-limit suite (dev)         | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics/session-analytics.negative.api.spec.ts`             |
| Product Events (`#23541`) all specs (dev)      | `npm run run:tests -- api --env=dev --spec="tests/api/ds/analytics/product-events.*.api.spec.ts"`                     |
| Product Events (`#23541`) positive suite (dev) | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics/product-events.positive.api.spec.ts`                |
| Product Events (`#23541`) negative suite (dev) | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics/product-events.negative.api.spec.ts`                |
| New Screens (`#23713`) positive suite (dev)    | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics/session-analytics-new-screens.positive.api.spec.ts` |
| New Screens (`#23713`) negative suite (dev)    | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics/session-analytics-new-screens.negative.api.spec.ts` |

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
- **`product-events.positive.api.spec.ts`** (`@ds_api @smoke/@regression @positive @mutating @orders` — `#23541`):
    - `[API-ANALYTICS-015]` (`@smoke`) Deeplink-to-order payload (`onboarding_complete` + `first_order_viewed`) returns `202 { accepted: 2 }` and persists both events in `analytics_productevent` with strictly zero `first_feed_viewed`.
    - `[API-ANALYTICS-016]` Deferred `first_feed_viewed` persists once with both `event_id` retry idempotency and per-install `(install, first_feed_viewed)` deduplication across guest and authenticated contractor JWT ingestion.
    - `[API-ANALYTICS-017]` Full organic `PRODUCT_EVENT_CLIENT_NAMES` batch with `order_id` UUID and exact max batch size boundary (`50` events).
- **`product-events.negative.api.spec.ts`** (`@ds_api @regression @negative @boundary @mutating` + `@security @auth` / `@orders` — `#23541`):
    - `[API-ANALYTICS-018]` (`@security @auth`) Missing `X-Install-ID` (`400`), missing/empty `events` (`400`), missing `event_name` (`400`), batch overflow `51` (`400`), invalid Bearer JWT (`401`), and SQLi `X-Install-ID` (`202`/`400`, zero server info leak).
    - `[API-ANALYTICS-019]` (`@orders`) Data-driven rejection of all `PRODUCT_EVENT_SERVER_ONLY_NAMES` (`backend-authored only`) and `PRODUCT_EVENT_INVALID_NAMES` (`not a valid choice`), atomic `400` mixed `[valid, invalid]` batch rejection (verifying `0` rows persisted in DB), invalid `occurred_at` (`400`), and non-UUID `order_id` (`400`).
- **`session-analytics-new-screens.positive.api.spec.ts`** (`@ds_api @mutating @smoke/@regression @positive @orders` — `#23713`):
    - `[API-ANALYTICS-020]` (`@smoke`) Open contract across all 5 updated tables (`session_search` flags `32/64/128` up to `int32` max `2147483647`, `session_search_action` & `session_action` arbitrary `type` up to 32 chars + `data`, `session_jdp` flags `32/64/128`, `session_jdp_action` `action_type: 11, 12, 13, 99, 32767` + `data`) with Zod schema alignment and retry idempotency.
    - `[API-ANALYTICS-021]` (`@regression`) Real active order matrix for MR `!702` (`D1` SB + `<60h`, `D2` SB + `>=144h`, `D3` Non-SB + `<60h`, plus unknown `order_id`) verifying `is_security_check_required` + shift-window preconditions and clean `session_jdp` ingestion (with and without client bit `32`) without 5xx.
- **`session-analytics-new-screens.negative.api.spec.ts`** (`@ds_api @mutating @regression @negative @boundary @security @orders` — `#23713`):
    - `[API-ANALYTICS-022]` BVA, partial-batch isolation & security matrix: empty `""`, whitespace `"   "`, `null`, and 33-char `type` (`errors.type`), `action_type: 0 / -1 / 32768 / 11.5 / null / "invalid_int"` (`errors.action_type`), negative `flags` across all 5 updated tables + `flags: 2147483648` (`errors.flags`), unchanged `session_onboarding` / `session_apply` / `session_apply_status` rejections, mixed valid+invalid batch isolation, and SQLi/XSS payloads in `type`/`data` without 5xx or server info leaks.
