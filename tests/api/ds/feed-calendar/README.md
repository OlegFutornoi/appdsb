# DS Feed Header Calendar API (`#23555` / `#23573`)

> **Source of Truth:** [Redmine #23555](https://redmine.eco-n-tech.co.uk/issues/23555) | [Redmine #23573](https://redmine.eco-n-tech.co.uk/issues/23573)

## Run Commands

| Scope                             | Command                                                                                                                                               |
| :-------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------- |
| All feed-calendar API tests (dev) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/feed-calendar/`                                   |
| Positive specs only               | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/feed-calendar/feed-calendar.positive.api.spec.ts` |
| Negative & security specs only    | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/feed-calendar/feed-calendar.negative.api.spec.ts` |
| Smoke (`@prod_safe`, read-only)   | `npm run run:tests -- --env=dev --tag=@ds_api,@prod_safe,@smoke,@orders`                                                                              |
| Mutating smoke & regression (dev) | `npm run run:tests -- --env=dev --tag=@ds_api,@mutating,@orders`                                                                                      |
| Staging run                       | `npm run run:tests -- --env=staging --tag=@ds_api,@orders`                                                                                            |

## Coverage Summary

- **`feed-calendar.positive.api.spec.ts`**:
    - `[API-FEEDCAL-001]` (`@prod_safe`, `@smoke`, `@regression`) Validates guest and authenticated contractor access to `GET /v2/orders/order/open/` with `shift_date` omitted vs valid Europe/Kyiv date, enforcing `feedOpenOrdersPageSchema` and Kyiv `date_start` alignment.
    - `[API-FEEDCAL-002]` (`@mutating`, `@smoke`, `@regression`) Seeds a multi-shift order (Day+2 & Day+5) and a Day+2-only order via `OrdersApi` + `CleanupRegistry`, verifying `shift_date` recall/exclusion and per-day `date_start` parity.
    - `[API-FEEDCAL-003]` (`@mutating`, `@regression`) Verifies strict AND composition of `shift_date` with `tags`, `brand`, `category`, `city`, `q`, and `search` (recall, exclusion, and full-row precision).
    - `[API-FEEDCAL-004]` (`@prod_safe`, `@regression`) Confirms empty `200 { count: 0, results: [] }` for non-matching `shift_date` + `q`/`city` with zero fallback.
    - `[API-FEEDCAL-009]` (`@mutating`, `@regression`) Verifies `ordering=date_start` and `ordering=-date_start` sort by the selected `shift_date` shift rather than an earlier shift on another day.
    - `[API-FEEDCAL-010]` (`@mutating`, `@regression`) Verifies Europe/Kyiv night-shift boundary (`23:00 -> 03:00`) matches the start day and excludes the next day.
    - `[API-FEEDCAL-011]` (`@mutating`, `@regression`) Verifies `shift_date` composes via AND with geo-radius (`lat`/`lng`): includes seeded Kyiv order on `Day+3`, excludes `Day+4` decoy, and excludes Kyiv order when queried from Odesa coordinates.
- **`feed-calendar.negative.api.spec.ts`**:
    - `[API-FEEDCAL-005]` (`@prod_safe`, `@regression`) Dynamic `shift_date` BVA: `400` (`shiftDateErrorSchema`) on whitespace, `DD-MM-YYYY`, `Feb 30`, `month 13`, and `"invalid"`; `200` on empty `shift_date=` and valid past/far-future dates (`count=0`), zero 5xx.
    - `[API-FEEDCAL-006]` (`@mutating`, `@regression`, `@negative`, `@security`) OWASP fuzzing (`SQLi`, `XSS`, path traversal, `CRLF`, 10KB payload returning `400`/`414`/`422`) on `shift_date` with `assertNoServerInfoLeak` and zero filter bypass.
    - `[API-FEEDCAL-007]` (`@prod_safe`, `@regression`, `@security`) Enforces rejection (`401`/`403`/`405`) of `POST`/`PUT`/`PATCH`/`DELETE` on `/v2/orders/order/open/?shift_date=...`.
    - `[API-FEEDCAL-008]` (`@prod_safe`, `@regression`, `@security`, `@auth`) MR 677 regression guard: anonymous and invalid-JWT `GET` to `/v1/orders/order/`, `/v1/orders/order/open/`, `/v1/orders/order/{id}/`, and `/v1/orders/order/{id}/shifts/` return `401`, while `GET /v2/orders/order/open/?shift_date=...` stays guest-accessible (`200`).
    - `[API-FEEDCAL-012]` (`@mutating`, `@regression`, `@negative`, `@security`, `@auth`) MR 677 v2 public parity: seeds an active open order via `OrdersApi` + `CleanupRegistry` and verifies guest access (`200`) across `/v2/orders/order/open/`, `/v2/orders/order/{id}/`, and `/v2/orders/order/{id}/shifts/` with non-empty payloads and zero HR PII / QR shift leak.
    - `[API-FEEDCAL-013]` (`@prod_safe`, `@regression`, `@security`, `@auth`) MR 677 BFLA: authenticated Contractor is blocked (`403`) on all 4 v1 order endpoints with zero server info or HR PII leak.
    - `[API-FEEDCAL-014]` (`@prod_safe`, `@regression`, `@security`, `@auth`) MR 677 RBAC & BOLA: CRM Agent gets `200` on all 4 v1 endpoints; HR gets `200` on own-scoped `/v1/orders/order/`, `{id}/`, `{id}/shifts/`, `403` on v1 open, and `404` on Company B detail & shifts.
