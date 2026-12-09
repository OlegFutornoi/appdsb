# DSB Dashboard «Зміни»: Pending & Refused Applies — Zero-Trust Plan

> **Source of Truth:** Redmine [#23591](https://redmine.eco-n-tech.co.uk/issues/23591) (BE MR DEV `!160`, FE MR `!58`, attachment `be-task-23591.md` & `voronka_vidkhyleni.png`)
> **Plan Mode:** `FULL`
> **Plan Status:** `DONE`
> **Evidence:** `evidence: N/A` (live dev API 7/7 + Web UI 5/5 + `npm run verify` + `test:infra` 14/14 + `test:mutation` 753/753 + independent `qa-reviewer` APPROVE)

## Goals & Non-Goals

### Goals

- Verify live `dev` Backend (`POST`/`GET /api/v1/tenants/dashboard/pending/`, `POST /api/v1/tenants/dashboard/`) and Frontend (`dev-crm-business.dospravy.com.ua`) implementation of Redmine `#23591`.
- Extend `shared/api/dsb/schemas/dashboard.schema.ts` and `shared/api/dsb/dashboardApi.ts` with strict Zod contracts and typed helpers for `/v1/tenants/dashboard/pending/` (including `rejected_by` nullable object and strict no-PII-leak check: no `phone`, `email`, `user_id`, `id` inside `rejected_by`).
- Extend `shared/api/common/shiftsApi.ts` with typed helpers to list `shift-refuse-reasons` and refuse an `applied` contractor shift as HR, Agent, or Tenant Admin.
- Cover Backend API across the full testing range:
    - Read-only `@prod_safe` contract/schema, `POST` & `GET` parity, pagination (`limit`/`offset`), `client[]` filter, Agent & Tenant Admin read access.
    - Live `@mutating` lifecycle & business-rule verification: `applied` (`rejected_by: null`, counted in `pending_summary.count` and `funnel.leaks.apply_not_confirmed`), refused by `HR` (`position: 'HR'`), refused by `Agent` (`position: 'агент'`), refused by `Tenant Admin` (`position: 'адміністратор'`), `pending_summary.count` excluding `refused`, `funnel.leaks.apply_not_confirmed` retaining unconfirmed refused shift, exclusion of `assigned` / `rejected` (post-assign) / `cancelled` shifts, period filtering by shift start date, `waiting_days` preserved on refused rows, and cleanup via `CleanupRegistry`.
    - Negative / BVA / OWASP API Security: unauthenticated `401`, non-CRM RBAC (`HR`, `Contractor` → `403`), malformed/reversed dates (`400`/`422`), negative/invalid `limit`/`offset`, unknown/invalid `client` UUIDs, XSS/SQLi payloads in `search`/`ordering`, no server info leaks.
- Cover Frontend Web UI across the full testing range:
    - Table renamed from «Відгуки без рішень» to «Відгуки чекають підтвердження або Відхилені» with 6 columns including «Відхилено».
    - Live network-to-UI parity for `applied` rows (`—` in «Відхилено», `Чекає N дн.` tag), `refused` rows (ПІБ, позиція, Europe/Kyiv `ДД.ММ.РРРР ГГ:хх`, `Чекає N дн.` tag), funnel leak badge «відхилені або непідтверджені» when `apply_not_confirmed > 0`, and zero runtime/console/API errors.
    - Negative Web UI: unauthenticated redirect to `/login`, no data leak on `/pending/`, responsive layout integrity.
- Update feature `README.md` files, sync `docs/test-registry.*` and `wiki/`, and pass all static + live quality gates (`npm run verify`, `npm run test:infra`, `npm run test:mutation`, live API + Web runs on `dev`, independent `qa-reviewer`).

### Non-Goals (Out of Scope)

- Testing on `staging` or `prod` (Redmine `#23591` Journal `#125656` confirms BE/FE commits are merged ONLY into `development` / `dev`).
- Mobile iOS (DS / DSB) UI tests (Journal `#125656`: mobile apps do not call `/v1/tenants/dashboard/pending/`).
- Creating synthetic `refused_auto` or cross-tenant DB fixtures requiring direct Django DB writes (we verify the `refused_auto` / `Система` / `автоматично` contract in Zod schema & UI rendering via route interception where needed, without touching host DB internals).
- Modifying existing `#23505` specs (`dashboard.positive.api.spec.ts`, `dashboard.positive.web.spec.ts`) beyond non-breaking schema extensions.

## Verified Facts (Evidence Ledger)

| Fact / Contract                                                                                                                                                                                                                       | Verification Source / Command                                                            | Status     |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------- | :--------- |
| `POST` & `GET /v1/tenants/dashboard/pending/` return `{ count, next, previous, results }` with `200` for both `ADMIN` and `AGENT` on `dev`                                                                                            | Live `dev` probe (`npx tsx`)                                                             | `VERIFIED` |
| OpenAPI `pending` item schema requires `contractor_shift_id`, `contractor_id`, `full_name`, `client`, `category_name`, `shift_start`, `waiting_days`, `rejected_by` (`full_name`, `position`, `rejected_at` or `null`)                | `npm run api:sync -- --refresh && npm run api:lookup -- dashboard/pending --product=dsb` | `VERIFIED` |
| `POST /v1/tenants/dashboard/` returns `pending_summary: { count, avg_waiting_days, max_waiting_days, waiting_over_7 }` and `funnel.leaks: { no_apply, apply_not_confirmed, confirmed_not_worked, worked_not_rated }`                  | Live `dev` probe (`npx tsx`)                                                             | `VERIFIED` |
| `GET /v1/orders/shift-refuse-reasons/` returns `200` with active non-system reasons for `ADMIN`, `AGENT`, and `HR`                                                                                                                    | Live `dev` probe (`npx tsx`)                                                             | `VERIFIED` |
| `PATCH /v1/orders/open-shift/{id}/open/` accepts `{ refuse: [contractorShiftId], refuse_reason_id }`                                                                                                                                  | `npm run api:lookup -- refuse --product=dsb`                                             | `VERIFIED` |
| Live `dev` FE (`dev-crm-business.dospravy.com.ua`) renders heading `Відгуки чекають підтвердження або Відхилені` (old `Відгуки без рішень` absent) and table columns `Виконавець`, `Магазин`, `Посада`, `Зміна`, `Чекає`, `Відхилено` | Live `dev` Playwright DOM probe                                                          | `VERIFIED` |
| Existing files `shared/api/dsb/dashboardApi.ts`, `shared/api/dsb/schemas/dashboard.schema.ts`, `shared/api/common/shiftsApi.ts`, `shared/helpers/dsbShiftRatingFlow.ts`, `tests/web/dsb/crm/pages/DashboardPage.ts` exist             | `read_file`                                                                              | `VERIFIED` |
| Existing `DSB-DASH-001..011` and `DSBCRM-DASH-001..006` are in `docs/test-registry.json`; new IDs `DSB-DASH-012..020` and `DSBCRM-DASH-007..011` have zero collisions                                                                 | `docs/test-registry.json` check                                                          | `VERIFIED` |

## Architectural Trade-offs

- **Option A (Chosen):** Add dedicated spec files `pending-rejected.positive.api.spec.ts` / `pending-rejected.negative.api.spec.ts` under `tests/api/dsb/dashboard/` and `pending-rejected.positive.web.spec.ts` / `pending-rejected.negative.web.spec.ts` under `tests/web/dsb/crm/specs/dashboard/`, reusing `DashboardApi`, `dashboard.schema.ts`, `ShiftsApi`, `createDsbShiftForRating`, and `DashboardPage`, with a typed role/BVA matrix in `shared/helpers/dashboardPendingCases.ts`.
    - _Pros:_ Clean separation of `#23591` traceability (`describe` title links directly to `#23591`), zero risk of regressing `#23505` specs, O(1) maintenance for role & BVA matrices, strict adherence to folder structure (specs + README only).
    - _Cons:_ Adds 4 new spec files + 1 shared catalog helper.
- **Option B (Rejected):** Append all `#23591` tests inline into existing `#23505` `dashboard.positive.api.spec.ts` and `dashboard.positive.web.spec.ts`.
    - _Why rejected:_ Mixes `@prod_safe` read-only `#23505` suites with `@mutating` shift-creation/refuse suites and blurs Redmine issue traceability.
- **10x Change-Cost & Negative Constraints:** Adding a new refuse role or BVA payload requires editing only `shared/helpers/dashboardPendingCases.ts`; DO NOT hardcode repeated BVA/RBAC payloads or raw selectors inline in `*.spec.ts`.

## Tasks & Dependency Graph

### T1: Schemas, API Clients & Data-Driven Catalog `[parallel]`

- **Files:**
    - Modify: `shared/api/dsb/schemas/dashboard.schema.ts`
    - Modify: `shared/api/dsb/dashboardApi.ts`
    - Modify: `shared/api/common/shiftsApi.ts`
    - Create: `shared/helpers/dashboardPendingCases.ts`
- **Test IDs & Tags:** Infrastructure layer (verified by `npm run typecheck` and `npm run test:mutation`)
- [x] Step 1: Add strict Zod schemas (`dashboardPendingRejectedBySchema`, `dashboardPendingItemSchema`, `dashboardPendingPageSchema`, `dashboardPendingSummarySchema`, `dashboardFunnelLeaksSchema`) in `shared/api/dsb/schemas/dashboard.schema.ts`.
- [x] Step 2: Add `getPending(filters, tokenOverride?)` and `getPendingViaGet(filters, tokenOverride?)` to `shared/api/dsb/dashboardApi.ts`, plus `rawGet(subPath, query?, token?)` for negative GET probes.
- [x] Step 3: Add `listShiftRefuseReasons(actorToken?)` and `refuseContractorShift(contractorId, contractorShiftId, refuseReasonId, actorToken?)` to `shared/api/common/shiftsApi.ts`.
- [x] Step 4: Create `shared/helpers/dashboardPendingCases.ts` with typed `PENDING_REJECTED_POSITIONS`, BVA/fuzz filter payloads, and Europe/Kyiv `ДД.ММ.РРРР ГГ:хх` formatter helper for network-to-UI parity assertions.
- [x] Step 5: Verify via: `npm run typecheck`

### T2: Backend API Positive, Lifecycle & Negative/Security Specs `[depends: T1]`

- **Files:**
    - Create: `tests/api/dsb/dashboard/pending-rejected.positive.api.spec.ts`
    - Create: `tests/api/dsb/dashboard/pending-rejected.negative.api.spec.ts`
- **Test IDs & Tags:**
    - `[DSB-DASH-012]` `@dsb_crm_api @smoke @prod_safe @positive @orders` — Contract & schema parity (`POST` & `GET /pending/`), Agent & Admin read access, pagination (`limit`/`offset`), `client[]` filter, no PII leak in `rejected_by`.
    - `[DSB-DASH-013]` `@dsb_crm_api @regression @mutating @positive @orders` — Live lifecycle: `applied` appears in `/pending/` with `rejected_by: null`, increments `pending_summary.count` & `funnel.leaks.apply_not_confirmed`; after HR refuse, stays in `/pending/` with `rejected_by.position === 'HR'`, valid ISO `rejected_at`, `waiting_days >= 0`, NO `phone`/`email`/`id`/`user_id` keys, `pending_summary.count` decrements (excludes refused), and `funnel.leaks.apply_not_confirmed` still counts the unconfirmed shift.
    - `[DSB-DASH-014]` `@dsb_crm_api @regression @mutating @positive @orders` — Role position mapping & exclusions: Agent refuse -> `position: 'агент'`; Tenant Admin refuse -> `position: 'адміністратор'`; assigned shift is excluded from `/pending/` and reduces `apply_not_confirmed`.
    - `[DSB-DASH-015]` `@dsb_crm_api @regression @mutating @positive @orders` — Period filtering by shift start date (row excluded when period does not include shift start, included when it does) and `client[]` filtering matches exact store.
    - `[DSB-DASH-016]` `@dsb_crm_api @regression @prod_safe @negative @security @orders` — Unauthenticated `401` on `POST` & `GET /pending/` with zero info leak.
    - `[DSB-DASH-017]` `@dsb_crm_api @regression @mutating @negative @security @orders` — RBAC: `HR` and `Contractor` receive `403` on `POST` & `GET /pending/` with zero info leak.
    - `[DSB-DASH-018]` `@dsb_crm_api @regression @prod_safe @negative @boundary @security @orders` — BVA & injection fuzzing on `/pending/` (malformed/reversed dates, negative/oversized `limit`/`offset`, invalid/unknown `client` UUIDs, XSS/SQLi in `search`/`ordering`, zero 500s or info leaks).
- [x] Step 1: Implement `tests/api/dsb/dashboard/pending-rejected.positive.api.spec.ts` with `CleanupRegistry` in `afterEach` for all `@mutating` tests.
- [x] Step 2: Implement `tests/api/dsb/dashboard/pending-rejected.negative.api.spec.ts` driven by `shared/helpers/dashboardPendingCases.ts`.
- [x] Step 3: Verify via: `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/dashboard/pending-rejected.positive.api.spec.ts tests/api/dsb/dashboard/pending-rejected.negative.api.spec.ts`

### T3: Frontend Web UI Page Object & Specs `[depends: T1]`

- **Files:**
    - Modify: `tests/web/dsb/crm/pages/DashboardPage.ts`
    - Create: `tests/web/dsb/crm/specs/dashboard/pending-rejected.positive.web.spec.ts`
    - Create: `tests/web/dsb/crm/specs/dashboard/pending-rejected.negative.web.spec.ts`
- **Test IDs & Tags:**
    - `[DSBCRM-DASH-007]` `@dsb_crm @smoke @prod_safe @positive @orders` — Heading «Відгуки чекають підтвердження або Відхилені» (old «Відгуки без рішень» absent), 6 columns including «Відхилено», zero runtime/console/API errors for both Tenant Admin and Agent.
    - `[DSBCRM-DASH-008]` `@dsb_crm @regression @mutating @positive @orders` — Live E2E BE→FE parity: create `applied` shift → verify funnel leak badge «відхилені або непідтверджені», row in pending table with `—` in «Відхилено» and `Чекає N дн.` → refuse as Agent → reload → verify ПІБ, `агент`, Europe/Kyiv `ДД.ММ.РРРР ГГ:хх` in «Відхилено» and `Чекає N дн.` retained; cleanup in `afterEach`.
    - `[DSBCRM-DASH-009]` `@dsb_crm @regression @prod_safe @positive @orders` — UI rendering contract across all `rejected_by` variants (`null` → `—`, `HR`, `агент`, `адміністратор`, `супервайзер`, `користувач`, `Система` / `автоматично`) via deterministic network response verification, ensuring Kyiv timezone formatting and zero XSS execution.
    - `[DSBCRM-DASH-010]` `@dsb_crm @regression @prod_safe @negative @security @orders` — Unauthenticated visitor redirected to `/login` and `/pending/` never returns 200.
    - `[DSBCRM-DASH-011]` `@dsb_crm @regression @prod_safe @negative @boundary @orders` — Empty state & narrow viewport (`1024px`, `768px`) rendering of pending/rejected table without page horizontal overflow or runtime errors.
- [x] Step 1: Extend `tests/web/dsb/crm/pages/DashboardPage.ts` with `pendingTableHeading`, `getPendingTableHeaders()`, `assertPendingTableStructure()`, `assertFunnelRejectedOrUnconfirmedBadgeVisible()`, and `getPendingTableRows()`.
- [x] Step 2: Implement `tests/web/dsb/crm/specs/dashboard/pending-rejected.positive.web.spec.ts` and `pending-rejected.negative.web.spec.ts`.
- [x] Step 3: Verify via: `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/dsb/crm/specs/dashboard/pending-rejected.positive.web.spec.ts tests/web/dsb/crm/specs/dashboard/pending-rejected.negative.web.spec.ts`

### T4: Docs, Registry, Wiki, Full Verification & Independent Review `[depends: T2, T3]`

- **Files:**
    - Modify: `tests/api/dsb/dashboard/README.md`
    - Modify: `tests/web/dsb/crm/specs/dashboard/README.md`
- [x] Step 1: Update both `README.md` files with Run Commands first and coverage summary for `#23591`.
- [x] Step 2: Run `npm run registry:sync && npm run wiki:sync && npm run repo:map`.
- [x] Step 3: Run full quality gates: `npm run verify && npm run test:infra && npm run test:mutation`.
- [x] Step 4: Run full DSB dashboard API + Web suites on `dev` to confirm zero regressions.
- [x] Step 5: Run independent `qa-reviewer` audit on all changed files and resolve any findings.

## Review Focus (Top Failure Modes)

1. **PII Leak in `rejected_by`:** Backend must NOT expose `phone`, `email`, `id`, or `user_id` inside `rejected_by` (verified strictly by `.strict()` Zod schema in T1 + assertions in T2 `[DSB-DASH-012..013]`).
2. **Counter Drift (`pending_summary.count` vs `/pending/` `count`):** `pending_summary.count` MUST count ONLY `applied` shifts, whereas `/pending/` includes `applied`, `refused`, and `refused_auto` (verified live in T2 `[DSB-DASH-013]`).
3. **Leaked Test Data on `dev`:** Every `@mutating` test creating a DSB order/shift MUST register `ordersApi.cleanupOrderAsCrm(order.id)` in `CleanupRegistry` and execute `cleanup.runAll()` in `afterEach` (verified in T2 `[DSB-DASH-013..015]` and T3 `[DSBCRM-DASH-008]`).
4. **Timezone / Date Formatting Mismatch on FE:** `rejected_at` is UTC ISO-8601 from BE and must render in `Europe/Kyiv` as `ДД.ММ.РРРР ГГ:хх` on FE (verified in T3 `[DSBCRM-DASH-008..009]`).
5. **RBAC Bypass on `/pending/`:** `HR` and `Contractor` must get `403`, unauthenticated must get `401`, and both `POST` and `GET` must be protected (verified in T2 `[DSB-DASH-016..017]` and T3 `[DSBCRM-DASH-010]`).

## Findings & Discovered Weak Spots

- **BE & FE Confirmed on `dev`:** All `#23591` requirements verified live on `dev`:
    - `POST`/`GET /v1/tenants/dashboard/pending/` return paginated `{ count, next, previous, results }` containing both `applied` (`rejected_by: null`) and `refused` (`rejected_by: { full_name, position, rejected_at }` with zero PII leak).
    - Live role position mapping confirmed: HR → `HR`, Agent → `агент`, Tenant Admin → `адміністратор`; `assigned` shifts excluded; `pending_summary.count` counts ONLY `applied` (decrements after refuse); `funnel.leaks.apply_not_confirmed` retains unconfirmed refused shift; period & `client[]` filters work.
    - FE (`dev-crm-business.dospravy.com.ua`) renders renamed heading «Відгуки чекають підтвердження або Відхилені», 6 columns including «Відхилено», funnel leak badge «відхилені або непідтверджені», `—` for `applied`, ПІБ + позиція + `Europe/Kyiv` `ДД.ММ.РРРР ГГ:хх` for `refused`, and `Чекає N дн.` tag.
- **Real Backend Bug Found (Out-of-Range Calendar Date → HTTP 500):** `POST /api/v1/tenants/dashboard/pending/` with `{ "date_from": "2026-02-30", "date_to": "2026-03-05" }` returns **HTTP 500** (`ValueError: day is out of range for month`) instead of `400 Bad Request` (and leaks Django Debug traceback when `DEBUG=True` on `dev`). Recommend filing a follow-up BE defect on `#23591` to validate calendar dates in the dashboard filter serializer.
- **Test Code Fixes Applied During Execution:** Scoped `DashboardPage.getPendingTableCard()` to require `.ant-table-thead th` containing `'Відхилено'` (prevents matching outer wrapper before table mount on Agent login) and normalized whitespace in `waitForPendingRowByContractor` (DOM collapses double spaces in contractor names).
