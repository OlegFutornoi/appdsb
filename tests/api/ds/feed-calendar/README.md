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
- **`feed-calendar.negative.api.spec.ts`**:
    - `[API-FEEDCAL-005]` (`@prod_safe`, `@regression`) Dynamic `shift_date` BVA: `400` (`shiftDateErrorSchema`) on whitespace, `DD-MM-YYYY`, `Feb 30`, `month 13`, and `"invalid"`; `200` on empty `shift_date=` and valid past/far-future dates (`count=0`), zero 5xx.
    - `[API-FEEDCAL-006]` (`@mutating`, `@regression`, `@negative`, `@security`) OWASP fuzzing (`SQLi`, `XSS`, path traversal, `CRLF`, 10KB payload returning `400`/`414`/`422`) on `shift_date` with `assertNoServerInfoLeak` and zero filter bypass.
    - `[API-FEEDCAL-007]` (`@prod_safe`, `@regression`, `@security`) Enforces rejection (`401`/`403`/`405`) of `POST`/`PUT`/`PATCH`/`DELETE` on `/v2/orders/order/open/?shift_date=...`.
    - `[API-FEEDCAL-008]` (`@prod_safe`, `@regression`, `@security`, `@auth`) MR 677 regression guard: anonymous `GET` to `/v1/orders/order/open/`, `/v1/orders/order/{id}/`, and `/v1/orders/order/{id}/shifts/` returns `401`, while `GET /v2/orders/order/open/?shift_date=...` stays guest-accessible (`200`).
