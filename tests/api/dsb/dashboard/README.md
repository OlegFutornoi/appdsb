# DSB Dashboard Part 3 API Tests (`#23505` / `#23504`)

## Run Commands

| Scenario / Suite                 | Command                                                                                                                                        |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Full Dashboard API suite (`dev`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/dashboard`                                |
| Positive smoke & exports (`dev`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/dashboard/dashboard.positive.api.spec.ts` |
| Negative & RBAC security (`dev`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/dashboard/dashboard.negative.api.spec.ts` |
| Via unified runner (`dev` smoke) | `npm run run:tests -- api --env=dev --tag=@dsb_crm_api,@smoke`                                                                                 |

## Coverage Summary

- **`dashboard.positive.api.spec.ts`** (`[DSB-DASH-001..007]`, `@prod_safe`; `@smoke` on `001`–`002`):
    - `[DSB-DASH-001]` Verifies `losses.segments` has exact 4 keys (`no_apply`, `pending`, `noshow`, `cancelled`) without `worked`, while `funnel`/`kpis`/`quality` retain `worked`, `with_confirmed >= with_worked`, and `#23494` funnel legends.
    - `[DSB-DASH-002]` Verifies descending ranking on `locations/` (created shifts DESC), `people/` (`by_location`, `by_category`), and paginated `people/locations/` + `people/categories/` (`installed/total` DESC).
    - `[DSB-DASH-003..006]` Validates all 4 XLSX exports (`people/locations/export/`, `people/categories/export/`, `people/staff/export/`, `outcomes/export/`): `POST` & `GET` support, MIME/filename, sheet name, header layout, numeric `0.00%` percentage format, full dataset ignoring `limit=1`, `—` empty-cell placeholders, text-stored `+380...` phone cells, FSM `Статус` codes, and `client[]`/`search`/`ordering` filters.
    - `[DSB-DASH-007]` Verifies unknown `client` UUIDs are safely ignored.
- **`dashboard.negative.api.spec.ts`** (`[DSB-DASH-008..010]`, `@mutating`, `@security`):
    - `[DSB-DASH-008]` Unauthenticated `401` + zero info leak across all 10 dashboard & export routes.
    - `[DSB-DASH-009]` Non-CRM RBAC (`HR`, `Contractor`) blocked with `403` + zero info leak across all 10 routes (CRM Agent has dashboard read access by design; `/billing` restriction is verified in `tests/api/dsb/billing/`).
    - `[DSB-DASH-010]` Malformed and reversed date ranges return `400`/`422` without info leaks.
