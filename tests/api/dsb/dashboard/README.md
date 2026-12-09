# DSB Dashboard API Tests (`#23505` / `#23504` / `#23591`)

## Run Commands

| Scenario / Suite                                | Command                                                                                                                                               |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full Dashboard API suite (`dev`)                | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/dashboard`                                       |
| Part 3 positive smoke & exports (`dev`)         | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/dashboard/dashboard.positive.api.spec.ts`        |
| Part 3 negative & RBAC security (`dev`)         | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/dashboard/dashboard.negative.api.spec.ts`        |
| `#23591` Pending & Refused positive (`dev`)     | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/dashboard/pending-rejected.positive.api.spec.ts` |
| `#23591` Pending & Refused negative/BVA (`dev`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/dashboard/pending-rejected.negative.api.spec.ts` |
| Via unified runner (`dev` smoke)                | `npm run run:tests -- api --env=dev --tag=@dsb_crm_api,@smoke`                                                                                        |

## Coverage Summary

- **`dashboard.positive.api.spec.ts`** (`[DSB-DASH-001..007]`, `[DSB-DASH-011]`, `@prod_safe`; `@smoke` on `001`–`002`):
    - `[DSB-DASH-001]` Verifies `losses.segments` has exact 4 keys (`no_apply`, `pending`, `noshow`, `cancelled`) without `worked`, while `funnel`/`kpis`/`quality` retain `worked`, `with_confirmed >= with_worked`, and `#23494` funnel legends.
    - `[DSB-DASH-002]` Verifies descending ranking on `locations/` (created shifts DESC), `people/` (`by_location`, `by_category`), and paginated `people/locations/` + `people/categories/` (`installed/total` DESC).
    - `[DSB-DASH-003..006]`, `[DSB-DASH-011]` Validates all 4 XLSX exports (`people/locations/export/`, `people/categories/export/`, `people/staff/export/`, `outcomes/export/`): `POST` & `GET` support, MIME/filename, sheet name, header layout, numeric `0.00%` percentage format, full dataset ignoring `limit=1`, `—` empty-cell placeholders, text-stored `+380...` phone cells, FSM `Статус` codes, and `client[]`/`search`/`ordering` filters.
    - `[DSB-DASH-007]` Verifies unknown `client` UUIDs are safely ignored.
- **`dashboard.negative.api.spec.ts`** (`[DSB-DASH-008..010]`, `@mutating`, `@security`):
    - `[DSB-DASH-008]` Unauthenticated `401` + zero info leak across all 10 dashboard & export routes.
    - `[DSB-DASH-009]` Non-CRM RBAC (`HR`, `Contractor`) blocked with `403` + zero info leak across all 10 routes.
    - `[DSB-DASH-010]` Malformed and reversed date ranges return `400`/`422` without info leaks.
- **`pending-rejected.positive.api.spec.ts`** (`[DSB-DASH-012..015]`, `#23591`):
    - `[DSB-DASH-012]` (`@prod_safe`, `@smoke`) Verifies `POST` & `GET /v1/tenants/dashboard/pending/` schema parity, Agent & Tenant Admin read access, pagination, unknown `client[]` safety, and strict no-PII-leak in `rejected_by`.
    - `[DSB-DASH-013]` (`@mutating`) Live lifecycle: `applied` shift appears with `rejected_by: null`, increments `pending_summary.count` & `funnel.leaks.apply_not_confirmed`; after HR refuse stays in `/pending/` with `position: "HR"`, decrements `pending_summary.count`, retains `apply_not_confirmed`, and cleans up in `afterEach`.
    - `[DSB-DASH-014]` (`@mutating`) Role mapping & exclusions: Agent refuse → `position: "агент"`, Tenant Admin refuse → `position: "адміністратор"`, assigned shift excluded from `/pending/`.
    - `[DSB-DASH-015]` (`@mutating`) Period filtering by shift start date and `client[]` store UUID filtering.
- **`pending-rejected.negative.api.spec.ts`** (`[DSB-DASH-016..018]`, `#23591`):
    - `[DSB-DASH-016]` (`@prod_safe`, `@security`) Unauthenticated & invalid-token `401` on `POST` & `GET /pending/` with zero info leak.
    - `[DSB-DASH-017]` (`@mutating`, `@security`) Non-CRM RBAC (`HR`, `Contractor`) blocked with `403` on `POST` & `GET /pending/`.
    - `[DSB-DASH-018]` (`@mutating`, `@boundary`, `@security`) Data-driven BVA & SQLi/XSS fuzzing on `/pending/` filter body with zero 500s or info leaks.
