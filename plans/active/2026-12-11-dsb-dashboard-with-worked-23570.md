# DSB Dashboard Funnel `with_worked` («Відпрацьовано змін») — Zero-Trust Plan

> **Source of Truth:** Redmine [#23570](https://redmine.eco-n-tech.co.uk/issues/23570) (parent context: [#23510](https://redmine.eco-n-tech.co.uk/issues/23510), backend MR DEV `!155`)
> **Plan Mode:** `FULL`
> **Plan Status:** `IN_REVIEW`
> **Git Branch:** `issues-23570`
> **Orchestrator Evidence:** `logs/orchestrator/20261213-063651-44527f/evidence.json`

## Implementation Status Assessment (Live `dev` Check)

- **Backend (`dev`):** **IMPLEMENTED & DEPLOYED** (`MR DEV !155` merged to `development`; intentionally NOT on `staging`/`production` yet per Journal `#125653`).
    - OpenAPI `POST/GET /v1/tenants/dashboard/` already documents `funnel.with_worked`: _"Slots that reached completed, reported, or agreed, whoever set the status. No-show, cancelled, apply, and still-assigned do not count."_
    - Live `dev` response `funnel.legends.with_worked` returns the updated copy: `"Скільки змін дійшли до завершення (completed, reported або agreed), хто б не поставив статус. Невихід, скасовано, відгук і ще призначено сюди не входять."`
- **Frontend (`dev`):** **NO FE CHANGES NEEDED** (per Journal `#125653`: UI already reads `funnel.with_worked`, column label stays «Відпрацьовано змін», FE does not render `funnel.legends`).
- **QA Automated Coverage:** **NOT YET COVERED** for #23570 (existing `tests/api/dsb/dashboard/` only checks `with_worked >= 0` from #23505).

## Requirements Checklist (Redmine #23570 + Journal #125653)

| ID  | Requirement                                                                                                                                                                                                                                                                                                                                                                                             | Target Layer                    | Test IDs                                                      |
| :-- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------ | :------------------------------------------------------------ |
| R1  | **Shift-level deduplication:** Counts shifts, not people. 2 contractors completing/agreeing on 1 shift (`amount: 2`) increment `funnel.with_worked` by `+1` and `funnel.with_rated` by `+1` (while `kpis.worked.agreed_assignments` increments by `+2`).                                                                                                                                                | API (`@mutating`)               | `[DSB-DASH-023]`                                              |
| R2  | **Contractor Stop (`completed`) → Confirmed (`agreed`):** Contractor Stop increments `with_worked` (`+1`) while `with_rated` stays `+0` and `leaks.worked_not_rated` increments (`+1`). Subsequent confirm (`agreed`) keeps `with_worked` at `+1` (no double count) and increments `with_rated` (`+1`).                                                                                                 | API (`@mutating`)               | `[DSB-DASH-020]`                                              |
| R3  | **System / Admin `completed` without user transition:** Direct status `completed` (without contractor transition) increments `with_worked` (`+1`), leaves `with_rated` at `+0`, and does NOT increment `Agreed`-only `kpis.worked.agreed_assignments`.                                                                                                                                                  | API (`@mutating`)               | `[DSB-DASH-021]`                                              |
| R4  | **Fora Excel file / Direct `agreed` without `completed` transition (#23510):** Setting `assigned` directly to `agreed` (zero `completed`/`reported` transition) increments BOTH `funnel.with_worked` (`+1`) and `funnel.with_rated` (`+1`), keeping `leaks.worked_not_rated` at `+0` and incrementing `kpis.worked.agreed_assignments` (`+1`).                                                          | API + Web Hybrid (`@mutating`)  | `[DSB-DASH-021]`, `[DSBCRM-DASH-013]`                         |
| R5  | **`reported` status & history preservation:** `reported` (not yet confirmed) counts in `with_worked` (`+1`) and NOT in `with_rated` (`+0`) or `kpis.worked.agreed_assignments` (`+0`). If status moves further after `reported` (e.g., to `cancelled`) while `reported` remains in transition history, `with_worked` STILL counts `+1` and `with_rated` stays `+0`.                                     | API (`@mutating`)               | `[DSB-DASH-020]`, `[DSB-DASH-022]`                            |
| R6  | **Excluded statuses & foreign tenant:** `applied`, `assigned`, `working`, `miss_work` (no-show), `cancelled`, `withdrawn`, `refused` do NOT increment `with_worked` or `with_rated`. Foreign/unknown tenant UUID returns `0` counts without cross-tenant leakage.                                                                                                                                       | API (`@mutating`, `@prod_safe`) | `[DSB-DASH-020]`, `[DSB-DASH-024]`, `[DSB-DASH-027]`          |
| R7  | **Non-regression on `Agreed`-only counters, stars, keys & legends:** `kpis.worked.agreed_assignments` counts ONLY `agreed`. Star rating (`control_rating`) is NOT required for `with_worked` or `with_rated`. Response keys unchanged; `funnel.legends.with_worked` reflects updated definition; invariants `with_worked >= with_rated` and `leaks.worked_not_rated === with_worked - with_rated` hold. | API (`@prod_safe`, `@mutating`) | `[DSB-DASH-019]`, `[DSB-DASH-020]`, `[DSB-DASH-021]`          |
| R8  | **RBAC & Auth:** Tenant Admin and Agent get `200` with identical `funnel` on `POST` & `GET /v1/tenants/dashboard/`. HR (store manager), Supervisor (deputy), and Contractor receive `403`. Unauthenticated & invalid JWT receive `401`. _(Note: No DSB Sales account exists in `.env.dev`; Sales RBAC is explicitly noted in Non-Goals.)_                                                               | API (`@prod_safe`, `@mutating`) | `[DSB-DASH-019]`, `[DSB-DASH-025]`                            |
| R9  | **Web UI Parity:** `/` (`Зміни` → `Шлях зміни`) keeps labels «Відпрацьовано змін» and «Підтверджено керуючим», displays exact API `funnel.with_worked` and `funnel.with_rated` for both Tenant Admin and Agent, reflects direct-`agreed` shifts via explicit before/after `+1` delta without >100% anomaly, and passes zero runtime errors guard.                                                       | Web (`@prod_safe`, `@mutating`) | `[DSBCRM-DASH-012]`, `[DSBCRM-DASH-013]`, `[DSBCRM-DASH-014]` |

## Goals & Non-Goals

### Goals

- Provide complete, deterministic API contract, lifecycle, negative/BVA, OWASP RBAC/security, and Hybrid Web UI test coverage for Redmine `#23570` (`funnel.with_worked`) on `dev`.
- Verify all 9 requirements (`R1`–`R9`) including exact #23510 direct-`agreed` reproduction via Django Admin, system `completed`, `reported` transition-history retention, 2-contractor shift deduplication, excluded statuses, and `Agreed`-only counter non-regression.
- Keep all test data 100% isolated to `AQATEST` store (`hrProfile.company.id`) and cleaned up via `CleanupRegistry` in `afterEach`.

### Non-Goals (Out of Scope)

- Modifying backend or frontend application source code (this repository is QA E2E automation only).
- Running mutating or #23570-specific tests on `staging` or `prod` (MR `!155` is merged to `development` only).
- Testing DSB `Sales` role RBAC (no `DSB_SALES_*` account is provisioned in `.env.dev`).
- Testing mobile iOS apps (dashboard is CRM Web + Tenant Dashboard API only).

## Verified Facts (Evidence Ledger)

| Fact / Contract                                                                                                                                                                                                                           | Verification Source / Command                                                      | Status     |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------- | :--------- |
| `POST /v1/tenants/dashboard/` & `GET /v1/tenants/dashboard/` return `200` with identical `funnel` for Tenant Admin and Agent                                                                                                              | Live probe `probe-grounding-23570.ts` + `npm run api:lookup -- dashboard`          | `VERIFIED` |
| OpenAPI `funnel.with_worked` description: _"Slots that reached completed, reported, or agreed, whoever set the status. No-show, cancelled, apply, and still-assigned do not count."_                                                      | `npm run api:lookup -- dashboard`                                                  | `VERIFIED` |
| Live `funnel.legends.with_worked`: `"Скільки змін дійшли до завершення (completed, reported або agreed), хто б не поставив статус. Невихід, скасовано, відгук і ще призначено сюди не входять."`                                          | Live probe `probe-23570.ts`                                                        | `VERIFIED` |
| `DSB_CONTRACTOR_1` and `DSB_CONTRACTOR_2` both belong to `AQATEST` (`43ab63f6-8c43-4a01-b982-9a2ffef8bff9`) and share 3 categories (`Вантажник`, `Двірник`, `Приймальник товарів`)                                                        | Live probe `probe-grounding-23570.ts`                                              | `VERIFIED` |
| Django Admin `/contractor/contractorshift/<id>/change/` has editable `<select name="status">` with values including `applied`, `assigned`, `working`, `miss_work`, `completed`, `reported`, `agreed`, `cancelled`, `withdrawn`, `refused` | Live probe `probe-django-cs.ts`                                                    | `VERIFIED` |
| `shared/api/common/djangoAdminApi.ts` exists and blocks `prod` unless `ALLOW_PROD_HARD_DELETE=true`                                                                                                                                       | `read_file`                                                                        | `VERIFIED` |
| `shared/api/dsb/dashboardApi.ts` and `shared/api/dsb/schemas/dashboard.schema.ts` exist                                                                                                                                                   | `read_file`                                                                        | `VERIFIED` |
| `tests/web/dsb/crm/pages/DashboardPage.ts` exists                                                                                                                                                                                         | `read_file`                                                                        | `VERIFIED` |
| `tests/api/dsb/dashboard/README.md` and `tests/web/dsb/crm/specs/dashboard/README.md` exist                                                                                                                                               | `find`                                                                             | `VERIFIED` |
| Highest existing IDs in `docs/test-registry.json`: `DSB-DASH-018` (API), `DSBCRM-DASH-011` (Web) → new IDs start at `DSB-DASH-019` and `DSBCRM-DASH-012`                                                                                  | `node` query on `docs/test-registry.json`                                          | `VERIFIED` |
| Live `kpis.worked` returns `{ agreed_assignments: int, confirmed_assignments: int, worked_hours: number\|string, pay_by_currency: record }` (OpenAPI declares `worked_hours` as string while live JSON returns number)                    | Live probe `probe-23570.ts`                                                        | `VERIFIED` |
| `POST /v1/tenants/dashboard/` returns `400`/`422` for malformed dates & inverted `date_from > date_to`                                                                                                                                    | Existing `tests/api/dsb/dashboard/dashboard.negative.api.spec.ts` (`DSB-DASH-010`) | `VERIFIED` |
| Contractor FSM `start` → `stop` (`completed`) → `report` (`reported`) → `confirmShiftAsHr(id, 'agreed', plannedNewTime)` with `control_rating: null` works on `dev`                                                                       | Existing `shared/helpers/dsbShiftRatingFlow.ts` (lines 149-181)                    | `VERIFIED` |
| `DashboardPage.gotoDashboard()` opens `/` (not `/dashboard`) and defaults to period ending today (`7 дн.`)                                                                                                                                | `read_file` on `tests/web/dsb/crm/pages/DashboardPage.ts`                          | `VERIFIED` |

## Architectural Trade-offs (FULL Mode)

- **Option A (Chosen):** Create dedicated, modular spec files `with-worked.positive.api.spec.ts` / `with-worked.negative.api.spec.ts` and `with-worked.positive.web.spec.ts` / `with-worked.negative.web.spec.ts` backed by a typed Single Source of Truth catalog `shared/helpers/dashboardWorkedCases.ts`, plus a prod-blocked `DjangoAdminApi.updateContractorShiftStatus()` helper to reproduce #23510 direct-status updates cleanly.
    - _Pros:_ Mirrors the existing `pending-rejected.*.spec.ts` feature-slice pattern in `tests/api/dsb/dashboard/` and `tests/web/dsb/crm/specs/dashboard/`; zero risk of destabilizing #23505/#23591 specs; O(1) change cost when adding excluded statuses or BVA payloads.
    - _Cons:_ Adds 4 new spec files and 1 helper module.
- **Option B (Rejected):** Append all #23570 lifecycle and negative cases into `dashboard.positive.api.spec.ts` / `dashboard.negative.api.spec.ts`.
    - _Why rejected:_ Mixes `@prod_safe` read-only #23505 suites with `@mutating` shift-lifecycle suites, bloats existing files past 600+ lines, and breaks clean Redmine URL traceability in `test.describe` titles.
- **10x Change-Cost & Negative Constraints:**
    - Adding a new excluded status, BVA payload, or security fuzz string requires editing only `shared/helpers/dashboardWorkedCases.ts`.
    - **DO NOT** hardcode repeated BVA/fuzz/excluded-status arrays inline in `*.spec.ts`.
    - **DO NOT** use `page.waitForTimeout()`, raw selectors in `*.spec.ts`, raw `as Record<string, unknown>` casts on typed entities, or silent `if (...) return;` skips.

## Tasks & Dependency Graph

### T1: Shared API Client, Schema & Typed Catalog `[parallel]`

- **Files:**
    - Modify: `shared/api/common/djangoAdminApi.ts`
    - Modify: `shared/api/dsb/dashboardApi.ts`
    - Modify: `shared/api/dsb/schemas/dashboard.schema.ts`
    - Modify: `shared/helpers/dsbShiftRatingFlow.ts`
    - Create: `shared/helpers/dashboardWorkedCases.ts`
- [x] Add `updateContractorShiftStatus(contractorShiftId, newStatus, allowRelogin?)` to `DjangoAdminApi` (MUST unconditionally `if (this.isProd) throw ...` ignoring `ALLOW_PROD_HARD_DELETE`, read change form HTML, preserve all existing `<input>` / `<select>` / `<textarea>` / split DateTime `_0`/`_1` / `timelogs-*` inline formset management fields & CSRF token, POST updated `status`, and assert `302` redirect without validation errors).
- [x] Add `getOverviewViaGet(filters?, tokenOverride?)` (building `URLSearchParams` with repeated `client` entries) and optional `tokenOverride?: string` parameter to `getOverview(filters?, tokenOverride?)` in `DashboardApi`.
- [x] Add typed `dashboardKpiWorkedSchema` (`agreed_assignments: z.number().int().min(0)`, `confirmed_assignments: z.number().int().min(0)`, `worked_hours: nonNegativeNumericSchema` [finite `>= 0` or `/^\d+(\.\d+)?$/`], `pay_by_currency: z.record(isoCurrencyCodeSchema [/^[A-Z]{3}$/], nonNegativeNumericSchema)`, `.passthrough()`) to `dashboardOverviewSchema` (`kpis.worked`) while keeping `.passthrough()` and existing `funnel.legends` optional so `@prod` specs remain 100% compatible.
- [x] Create `shared/helpers/dashboardWorkedCases.ts` as Single Source of Truth for: `WORKED_LEGEND_REQUIRED_TOKENS`, `EXCLUDED_DIRECT_STATUS_CASES` (`miss_work`, `cancelled`, `withdrawn`; plus `refused` tested via `ShiftsApi.refuseContractorShift()`), `WORKED_OVERVIEW_BVA_CASES`, `WORKED_OVERVIEW_SECURITY_FUZZ_CASES`, and `getWideDashboardPeriod()`.
- [x] Verify via: `npm run typecheck`

### T2: API Positive & Lifecycle Specs (`#23570`) `[depends: T1]`

- **Files:**
    - Create: `tests/api/dsb/dashboard/with-worked.positive.api.spec.ts`
    - Modify: `tests/api/dsb/dashboard/README.md`
- **Test IDs & Tags:**
    - `[DSB-DASH-019]` `@dsb_crm_api @prod_safe @smoke @positive @orders` — Read-only contract & invariants: POST vs GET parity, Tenant Admin vs Agent parity, `with_worked >= with_rated`, `leaks.worked_not_rated === with_worked - with_rated`, updated `funnel.legends.with_worked` tokens, `kpis.worked` schema.
    - `[DSB-DASH-020]` `@dsb_crm_api @mutating @regression @positive @orders` — Full contractor FSM progression (`applied` → `assigned` → `working` → `completed` → `reported` → `agreed` without star rating): verifies exact deltas on `with_worked`, `with_rated`, `leaks.worked_not_rated`, and `kpis.worked.agreed_assignments` at every stage.
    - `[DSB-DASH-021]` `@dsb_crm_api @mutating @regression @positive @orders` — Direct status updates without contractor transition (#23510 reproduction): (A) `assigned` → direct `agreed` via Django Admin (`with_worked` +1, `with_rated` +1, `leaks.worked_not_rated` +0, `kpis.worked.agreed_assignments` +1); (B) `assigned` → direct `completed` via Django Admin (`with_worked` +1, `with_rated` +0, `leaks.worked_not_rated` +1, `kpis.worked.agreed_assignments` +0).
    - `[DSB-DASH-022]` `@dsb_crm_api @mutating @regression @positive @orders` — Transition history retention: (A) contractor reaches `reported`, then status moves further via Django Admin (`cancelled`) → `with_worked` STILL increments `+1` while `with_rated` stays `+0` and `kpis.worked.agreed_assignments` stays `+0`; (B) contractor reaches `completed`, then status moves to `cancelled` → `with_worked` STILL increments `+1` while `with_rated` stays `+0`.
    - `[DSB-DASH-023]` `@dsb_crm_api @mutating @regression @positive @orders` — Shift-level deduplication & mixed-status shift: (A) 1 shift with `amount: 2` where both `DSB_CONTRACTOR_1` and `DSB_CONTRACTOR_2` apply, get assigned, and reach `agreed` → `funnel.with_worked` `+1`, `funnel.with_rated` `+1`, `kpis.worked.agreed_assignments` `+2`; (B) 1 shift with `amount: 2` where C1 reaches `agreed` and C2 is `miss_work` → `funnel.with_worked` `+1`, `funnel.with_rated` `+1`.
    - `[DSB-DASH-024]` `@dsb_crm_api @mutating @regression @positive @orders` — Excluded statuses: `refused` (via `ShiftsApi.refuseContractorShift()`) and `miss_work`, `cancelled`, `withdrawn` (via `EXCLUDED_DIRECT_STATUS_CASES` in Django Admin) — none increment `funnel.with_worked` or `funnel.with_rated`.
- [x] Implement `with-worked.positive.api.spec.ts` with `CleanupRegistry` in `afterEach`, `test.describe.configure({ mode: 'serial' })` for mutating suite, and full Redmine URL in `test.describe` titles.
- [x] Update `tests/api/dsb/dashboard/README.md` (Run Commands table first).
- [x] Verify via: `npm run run:compact -- env TEST_ENV=dev CLEANUP_AFTER_TEST=true npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/dashboard/with-worked.positive.api.spec.ts`

### T3: API Negative, RBAC, BVA & Security Specs (`#23570`) `[depends: T1]`

- **Files:**
    - Create: `tests/api/dsb/dashboard/with-worked.negative.api.spec.ts`
    - Modify: `tests/api/dsb/dashboard/README.md`
- **Test IDs & Tags:**
    - `[DSB-DASH-025]` `@dsb_crm_api @mutating @regression @negative @security @orders` — RBAC/BFLA: HR, Supervisor (via `OnboardingApi.resetSupervisorAndLogin()`), and Contractor receive `403` on both `POST` and `GET /v1/tenants/dashboard/`; Unauthenticated and invalid JWT receive `401`; zero server info leaks.
    - `[DSB-DASH-026]` `@dsb_crm_api @mutating @regression @negative @boundary @security @orders` — Data-driven BVA & OWASP API8 fuzzing (`WORKED_OVERVIEW_BVA_CASES`, `WORKED_OVERVIEW_SECURITY_FUZZ_CASES`) on `POST` & `GET /v1/tenants/dashboard/`: malformed dates, inverted ranges, invalid client UUIDs, SQLi/XSS payloads return `400`/`422` (never `5xx`, never `401`/`403`, zero info leaks).
    - `[DSB-DASH-027]` `@dsb_crm_api @prod_safe @regression @negative @security @orders` — Foreign/unknown client UUID isolation (`00000000-0000-4000-8000-000000000001`): returns `200` with `created === 0`, `with_worked === 0`, `with_rated === 0`, zero cross-tenant leakage.
- [x] Implement `with-worked.negative.api.spec.ts` driven from `dashboardWorkedCases.ts`, placing `@prod_safe` `[DSB-DASH-027]` in its own read-only `test.describe` and `@mutating` `[DSB-DASH-025]`–`[DSB-DASH-026]` in a separate `test.describe` with `test.describe.configure({ mode: 'serial' })` to avoid shared supervisor-session contention.
- [x] Verify via: `npm run run:compact -- env TEST_ENV=dev CLEANUP_AFTER_TEST=true npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/dashboard/with-worked.negative.api.spec.ts`

### T4: Web UI Page Object & Specs (`#23570`) `[depends: T1]`

- **Files:**
    - Modify: `tests/web/dsb/crm/pages/DashboardPage.ts`
    - Create: `tests/web/dsb/crm/specs/dashboard/with-worked.positive.web.spec.ts`
    - Create: `tests/web/dsb/crm/specs/dashboard/with-worked.negative.web.spec.ts`
    - Modify: `tests/web/dsb/crm/specs/dashboard/README.md`
- **Test IDs & Tags:**
    - `[DSBCRM-DASH-012]` `@dsb_crm @prod_safe @smoke @positive @orders` — Network-to-UI parity for both Tenant Admin and Agent: opens `/`, intercepts `POST /api/v1/tenants/dashboard/`, verifies «Відпрацьовано змін» and «Підтверджено керуючим» labels and exact displayed counts match API `funnel.with_worked` & `funnel.with_rated`, asserts `with_worked >= with_rated`, zero runtime errors.
    - `[DSBCRM-DASH-013]` `@dsb_crm @mutating @regression @positive @orders` — Hybrid API + UI E2E (#23510 reproduction): captures baseline UI «Відпрацьовано змін» & «Підтверджено керуючим» on `/` (`7 дн.`), seeds a same-day direct-`agreed` shift (no `completed` transition, explicit today schedule so it is inside the `7 дн.` window) via API + Django Admin, reloads `/` and verifies exact `+1` UI delta on both «Відпрацьовано змін» and «Підтверджено керуючим» matching the live API response with zero runtime errors, cleans up via `CleanupRegistry`.
    - `[DSBCRM-DASH-014]` `@dsb_crm @prod_safe @regression @negative @security @orders` — Unauthenticated redirect to `/login` with zero leaked dashboard funnel data.
- [x] Add `getFunnelStageCount(stageLabel)` / `assertFunnelWorkedParity(overview)` methods to `DashboardPage.ts` using user-facing locators (zero raw selectors in specs).
- [x] Implement `with-worked.positive.web.spec.ts` and `with-worked.negative.web.spec.ts` + update `tests/web/dsb/crm/specs/dashboard/README.md`.
- [x] Verify via: `npm run run:compact -- env TEST_ENV=dev CLEANUP_AFTER_TEST=true npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/dsb/crm/specs/dashboard/with-worked.positive.web.spec.ts tests/web/dsb/crm/specs/dashboard/with-worked.negative.web.spec.ts`

### T5: Registry, Wiki & Full Verification Gate `[depends: T2, T3, T4]`

- [x] Run `npm run registry:sync && npm run wiki:sync`.
- [x] Run `npm run verify && npm run test:infra && npm run test:mutation`.

## Review Focus (Top Failure Modes)

1. **Delta Pollution on Shared Store (`AQATEST`):** Mutating tests MUST snapshot baseline `getOverview({ ...period, client: [hrProfile.company.id] })` immediately before mutating, run serially (`mode: 'serial'`), and clean up every created order in `afterEach` via `CleanupRegistry`.
2. **Midnight Rollover / Period Boundary:** Shift schedules created near midnight Kyiv can land on the next calendar day; always use `getWideDashboardPeriod()` (`-30d` to `+14d`) for lifecycle assertions so the created shift is guaranteed inside `[date_from, date_to]`.
3. **Django Admin Direct Update Side Effects:** `updateContractorShiftStatus()` MUST preserve all existing required form fields (`contractor`, `shift`, `timelogs-*`) and assert `302` redirect (not `200` with form validation errors), and MUST strictly throw on `TEST_ENV=prod`.
4. **False-Positive Validation / RBAC Tests:** BVA/fuzz tests MUST assert `[400, 422]` (never accept `401`/`403` or `500`), and RBAC tests MUST use authenticated lower-privilege tokens and verify `403` with `assertNoServerInfoLeak()`.
5. **Web UI Funnel Parsing Fragility:** Reading rendered numbers for «Відпрацьовано змін» / «Підтверджено керуючим» must use scoped container locators tied to `this.funnelHeading` and web-first `expect.poll(...)` retries rather than brittle CSS nth-child indices or fixed sleeps.

## Findings & Discovered Weak Spots

- **Pre-existing BE date validation bug (out of #23570 scope):** `POST /v1/tenants/dashboard/` returns `HTTP 500` on an impossible ISO-formatted calendar date like `YYYY-02-30`, whereas non-ISO strings, `DD-MM-YYYY`, inverted ranges, malformed `client` UUIDs, and SQLi/XSS payloads cleanly return `400`. Covered valid BVA/fuzz payloads in `[DSB-DASH-026]` without weakening status assertions (`[400, 422]`).
- **Live `dev` verification results:**
    - API: `9/9` passed (`DSB-DASH-019`..`DSB-DASH-027`).
    - Web CRM: `3/3` passed (`DSBCRM-DASH-012`..`DSBCRM-DASH-014`).
    - Static & infra gates: `npm run verify` PASS (`244` tests registered, `0` ESLint/AST/import/format errors), `npm run test:infra` `14/14` passed, `mutation-check --changed` `152/152` (100%) killed.
