# DSB Store Promotions API Tests (`#23522` + `#23574`)

## Run Commands

| Scope / Scenario                        | Command                                                                                                                                         |
| :-------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------- |
| Full Store Promotions API suite (`dev`) | `npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/store-promotions`                                       |
| Positive suite only                     | `npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/store-promotions/store-promotions.positive.api.spec.ts` |
| Negative / BVA / Security suite only    | `npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/store-promotions/store-promotions.negative.api.spec.ts` |
| Prod-safe read/auth smoke checks        | `npm run run:tests -- api --env=dev --spec="tests/api/dsb/store-promotions/*.spec.ts" --tag=@prod_safe`                                         |

## Coverage Summary

- **`store-promotions.positive.api.spec.ts` (`[DSB-STOREPROMO-001]`–`[DSB-STOREPROMO-004]`, `[DSB-STOREPROMO-006]`–`[DSB-STOREPROMO-010]`):**
    - `GET /v1/orders/store-promotions/` schema (`client_type`, `(shop_number, id)` ordering, Admin/Agent/HR `200`).
    - `PUT /v1/orders/store-promotions/` `dry_run` no-write, `replace: true` full-month replace, `replace: false` upsert, unknown/inactive shop reporting.
    - `POST /v1/orders/store-promotions/import/` UTF-8 BOM CSV & `.xlsx` import.
    - `#23574` positive `50`-shop boundary (+ extra inactive rows & independent month).
    - `#23522` `+10%` shift rate elevation, base `hourly_rate` preservation, deactivation reset, next-month exclusion, immediate `is_hot` cache invalidation + `±is_hot` pagination sorting on `GET /v1/companies/company/`, and Mobile v2 `is_hot_offer` + hot-first ordering.
- **`store-promotions.negative.api.spec.ts` (`[DSB-STOREPROMO-005]`, `[DSB-STOREPROMO-011]`–`[DSB-STOREPROMO-019]`):**
    - `promo_month` query BVA, `PUT` single-fault payload BVA, BOPLA read-only field injection guard, CSV/XLSX malformed & unknown-shop `400` rejection.
    - `#23574` `51`-shop cap atomic rollback (`A tenant may have at most 50 active promo shops in one month.`) across JSON (`replace: true`, `replace: false`, `dry_run: true`) and cabinet CSV import.
    - OWASP API1/API2/API5/API8 auth, Partner `ApiKey` scope enforcement (`403` on barcode-only key), Contractor BFLA, cross-scheme `ApiKey`/JWT checks, cross-tenant `client_id` isolation, and SQLi/XSS/LIKE-wildcard fuzzing.
