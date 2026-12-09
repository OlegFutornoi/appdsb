# DS Feed Quick Filters API (`#23553`)

> **Source of Truth:** [Redmine #23553](https://redmine.eco-n-tech.co.uk/issues/23553)

## Run Commands

| Scope                            | Command                                                                                                                                             |
| :------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------- |
| All feed-filters API tests (dev) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/feed-filters/`                                  |
| Positive specs only              | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/feed-filters/feed-filters.positive.api.spec.ts` |
| Negative & security specs only   | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/feed-filters/feed-filters.negative.api.spec.ts` |
| Smoke (`@prod_safe`)             | `npm run run:tests -- --env=dev --tag=@ds_api,@smoke,@orders`                                                                                       |
| Staging run                      | `npm run run:tests -- --env=staging --tag=@ds_api,@orders`                                                                                          |

## Coverage Summary

- **`feed-filters.positive.api.spec.ts`**:
    - `[API-FEEDFILTER-001]` Validates `GET /v2/orders/order/feed-filters/` Zod contract, canonical 8-tag ordering (`is_available: false` only for `remote`), and brand parity with open orders.
    - `[API-FEEDFILTER-002]` Verifies HR dictionaries (`order-advantages`, `key-requirements`, `expirience-requirements`) contain all required `#23553` chips.
    - `[API-FEEDFILTER-003]` End-to-end creates & activates tagged vs plain orders and validates recall, precision, and `feed_tags` echo for all 7 available tags (`no_experience`, `night_shift`, `weekend`, `housing`, `own_car`, `reservation`, `teens`).
    - `[API-FEEDFILTER-004]` Verifies multi-tag `AND` intersection (`?tags=housing,night_shift`), multi-brand `OR` union (`?brand=A&brand=B`), and combined `tags + brand + city + category` filtering.
    - `[API-FEEDFILTER-005]` Verifies combined `tags + q` text search recall/precision and empty-set mismatch behavior.
- **`feed-filters.negative.api.spec.ts`**:
    - `[API-FEEDFILTER-006]` Negative & boundary tag params (`remote`, unknown, legacy `minors`, mixed valid+invalid, uppercase, empty, commas-only, whitespace).
    - `[API-FEEDFILTER-007]` Negative & boundary brand params (nonexistent, comma-joined non-splitting, empty, whitespace).
    - `[API-FEEDFILTER-008]` OWASP API security: SQLi/XSS/LIKE-wildcard/oversized fuzzing (zero filter bypass + `assertNoServerInfoLeak`), unauthenticated dictionary `401`, and `405` on mutating methods against `feed-filters`.
