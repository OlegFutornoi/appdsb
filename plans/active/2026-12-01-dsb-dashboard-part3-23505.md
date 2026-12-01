# DSB Dashboard Part 3 (`#23505` FE / `#23504` BE) — QA Verification & Automation Plan

> **Source of Truth:**
>
> - Primary (FE): Redmine [#23505](https://redmine.eco-n-tech.co.uk/issues/23505) (`QA`, `High`, `Release V3`)
> - Paired (BE): Redmine [#23504](https://redmine.eco-n-tech.co.uk/issues/23504) (`QA`, `High`, MR !144 merged to `development`, commit `204c4b8`)
> - Regression Reference: Redmine [#23494](https://redmine.eco-n-tech.co.uk/issues/23494) (`Closed`, Shift Flow auto-confirmations + `last_app_login_at` + funnel legends)
> - Historical Context: Redmine [#23332](https://redmine.eco-n-tech.co.uk/issues/23332) (`Closed`, previous stores report & funnel dropdown)
>
> **Status:** `PLANNING — Ready for DEV Verification & Automation`
> **Created:** `2026-12-01` | **Target Env:** `dev` (`DSB_ADMIN_API_URL` + `DSB_CRM_WEB_URL`; NOT deployed to `staging`/`prod` yet)
> **Issue Traceability Rule (Mandatory):** Every automated spec created from this plan MUST include `https://redmine.eco-n-tech.co.uk/issues/23505` (and `#23504` for BE API specs) directly in its `test.describe(...)` title.

---

## 1. Scope & API Contract Summary (`#23505` + `#23504`)

Base API prefix: `/api/v1/tenants/dashboard/` (POST with JSON body `{ "date_from": "YYYY-MM-DD", "date_to": "YYYY-MM-DD", "client": ["<uuid>", ...] }`; GET also supported, POST is primary to avoid HTTP 414 on large store lists).

1. **4 New XLSX Exports («Вивантажити» buttons):**
    - `people/locations/export/` → `dashboard_people_locations.xlsx` (sheet `Магазини`): `Магазин | Адреса | Керуючий | Встановили | Усього в реєстрі | Встановили, % | Зміни в періоді` (`%` numeric `0.00%`; `Так`/`Ні`).
    - `people/categories/export/` → `dashboard_people_categories.xlsx` (sheet `Посади`): `Посада | Встановили | Усього в реєстрі | Встановили, %`.
    - `people/staff/export/` → `dashboard_people_staff.xlsx` (sheet `Працівники`, also accepts `search`, `ordering`): `Працівник | Телефон | Магазин | Адреса | Посада | Стан | Push | Останній вхід` (phone full `+380...` as text; `Стан` ∈ `Активний | Неактивний | Не встановив`; `Push` = `Так`/`Ні`; `Останній вхід` = `dd.mm.yyyy hh:mm`, `Europe/Kyiv`).
    - `outcomes/export/` → `dashboard_outcomes.xlsx` (sheet `Результати`, period required): `Виконавець | Магазин | Адреса | Посада | Початок | Результат | Статус` (`Результат` ∈ `Відпрацьовано | Невихід | Скасовано | У процесі`; `Статус` = FSM code).
    - **Common XLSX Rules:** `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`; `Content-Disposition: attachment; filename="<name>.xlsx"`; returns **full filtered dataset** (ignores `limit`/`offset`); Row 1 = bold block title, Row 2 = `Компанія: … · Період: …`, Row 3 = blank, Row 4 = bold header, no totals row; empty cell values rendered as `—`.
2. **Descending Ranking (BE-sorted, FE renders as-is):**
    - `locations/` («Зміни» → «Магазини»): created shifts DESC, then `name`, `id`.
    - `people/` (`by_location`) & new paginated `people/locations/` («Персонал» → «Встановлення по магазинах»): `installed / total` DESC.
    - `people/` (`by_category`) & new paginated `people/categories/` («Персонал» → «Встановлення по посадах»): `installed / total` DESC.
3. **«Зміни» → «Куди зникають зміни» (`losses.segments`):**
    - Exactly **4** segments: `no_apply`, `pending`, `noshow`, `cancelled`.
    - `worked` («Відпрацьовано») removed from `losses.segments` and from this UI widget, while preserved in `funnel.with_worked`, `kpis.worked.*`, and `quality.worked`.
4. **Remove Dropdown «Замовлення по магазинам» (FE only):**
    - Removed from Shift Funnel UI (context from `#23332` / `#23315` already answered by dev in Journal `#124833`).
5. **Horizontal Scroll on «Персонал» → «Список працівників» (FE only):**
    - `DashboardStaffTable` scrolls horizontally without clipping columns or breaking page layout.
6. **Regression Check (`#23494`):**
    - Shift Funnel «Підтверджено» counts both manual and auto-confirmed shifts (not just rated shifts), legends present, and staff activity uses `last_app_login_at`.
7. **Out of Scope:** Funnel depth clickable zones (planning item 6 — deferred to separate task), production deployment.

---

## 2. Manual & Automated QA Verification Checklist

### A. Backend API Contracts, Exports & Ranking (`DSB_ADMIN_API_URL`, `dev`)

- [ ] Verify `POST /api/v1/tenants/dashboard/`: `losses.segments` contains exact 4 keys (`no_apply`, `pending`, `noshow`, `cancelled`), zero `worked` key; `funnel.with_worked`, `kpis.worked`, and `quality.worked` remain intact.
- [ ] Verify `POST /api/v1/tenants/dashboard/locations/`: results sorted by created shifts DESC (tie-breaker `name`, `id`).
- [ ] Verify `POST /api/v1/tenants/dashboard/people/` (`by_location`, `by_category`) AND paginated `people/locations/` + `people/categories/` (`limit <= 100`): sorted by `installed / total` DESC.
- [ ] Verify all 4 XLSX export endpoints (`people/locations/export/`, `people/categories/export/`, `people/staff/export/`, `outcomes/export/`):
    - [ ] `200 OK`, exact `Content-Type` (`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`) and `Content-Disposition` filename.
    - [ ] Valid XLSX archive with expected sheet name, Row 1 title, Row 2 `Компанія: … · Період: …`, Row 3 blank, Row 4 exact column headers, no totals row, empty values as `—`.
    - [ ] Full dataset exported when `limit=1&offset=0` is sent (pagination ignored).
    - [ ] Active filters (`date_from`, `date_to`, `client[]`, plus `search`/`ordering` for staff) strictly reflected in exported rows.
    - [ ] `people/staff/export/`: phone numbers are full `+380...` stored as text cells (not numeric/scientific notation), `Стан` / `Push` / `Останній вхід` match format.
    - [ ] `outcomes/export/`: period window enforced, `Результат` in allowed enum, `Статус` is FSM code.
- [ ] Verify RBAC & negative cases: `401` unauthenticated, `403` for non-admin roles (`DSB_FORA_AGENT_EMAIL`, `DSB_FORA_HR_PHONE`, contractor), graceful handling of unknown `client` UUIDs (ignored per contract) and invalid date ranges (`date_from > date_to` or malformed date).
- [ ] Verify `#23494` regression: funnel confirmed shifts include auto-confirmed shifts and API returns funnel legends.

### B. Frontend Web UI (`DSB_CRM_WEB_URL`, `dev`)

- [ ] **4 «Вивантажити» buttons:** visible in «Персонал» → «Встановлення по магазинах», «Встановлення по посадах», «Список працівників», and «Зміни» → «Що сталося зі змінами»; clicking each downloads valid `.xlsx` with expected filename and active UI filters applied (full dataset, not just visible page).
- [ ] **UI Ranking:** order of rows/bars in «Зміни» → «Магазини», «Персонал» → «Встановлення по магазинах», and «Персонал» → «Встановлення по посадах» matches API descending order without FE re-sorting drift.
- [ ] **«Куди зникають зміни»:** renders only 4 segments (`Заявка без відгуку`, `В очікуванні`, `Невихід`, `Скасовано`); «Відпрацьовано» is absent here, while KPI cards and Shift Funnel still display worked metrics.
- [ ] **Dropdown «Замовлення по магазинам»:** completely removed from Shift Funnel block; no broken layout or console errors.
- [ ] **Horizontal scroll (`DashboardStaffTable`):** «Персонал» → «Список працівників» has working horizontal scroll (`scrollWidth > clientWidth` on constrained viewports e.g. `1280px` / `1024px` / `768px`), all columns reachable, no page-level horizontal overflow.
- [ ] **Regression (`#23494` & `#23332`):** Shift Funnel legends visible, confirmed bar matches API, existing «Магазини» stores report (if still present) unaffected.

---

## 3. Fast Frontend Health & Regression Guard (`DSB_CRM_WEB_URL`)

Designed to run in **~15–25s** after any FE/BE deploy on `dev`, `staging`, or `prod` (100% read-only `@prod_safe`):

1. **Runtime Error Telemetry (always on during Web specs):**
    - Fail immediately on any uncaught `pageerror`, `console.error`, or `/api/v1/tenants/dashboard/*` HTTP `>= 400` response.
2. **Single-Login Fast FE Smoke (`[DSBCRM-DASH-001]`, `@smoke`):**
    - Walks both **«Зміни»** and **«Персонал»** tabs in one session (~15s): verifies all key widgets render with real data (zero `NaN`/`undefined`/blank crash), KPI `Відпрацьовано` intact, Shift Funnel legends intact (`#23494`), dropdown «Замовлення по магазинам» absent, «Куди зникають зміни» has exact 4 segments (no «Відпрацьовано»), and all 4 «Вивантажити» buttons are visible & enabled.
3. **Filter & State-Change Smoke (`[DSBCRM-DASH-002]`, `@smoke`):**
    - Switches period / store filter and verifies dashboard API requests succeed (`200 OK`) and UI updates without errors or stale crashes.
4. **UI vs API Ranking Parity (`[DSBCRM-DASH-003]`, `@regression`):**
    - Compares rendered top rows in «Зміни» → «Магазини», «Персонал» → «Встановлення по магазинах», and «Встановлення по посадах» directly against live API payload order.
5. **Real 4× XLSX Download Verification (`[DSBCRM-DASH-004]`, `@regression`):**
    - Clicks all 4 «Вивантажити» buttons via `page.waitForEvent('download')`, checks filenames, valid XLSX structure, headers, `—` placeholders, and text-formatted `+380...` phones.
6. **Multi-Viewport Horizontal Scroll & Layout Guard (`[DSBCRM-DASH-005]`, `@smoke`):**
    - Resizes viewport (`1440×900` → `1024×768` → `768×1024`) in <1s: verifies `DashboardStaffTable` container scrolls horizontally (`scrollWidth > clientWidth`) while page root has no broken horizontal overflow (`documentElement.scrollWidth <= innerWidth + 2`).
7. **RBAC Negative Guard (`[DSBCRM-DASH-006]`, `@regression`):**
    - Non-admin CRM role (`DSB_FORA_AGENT_EMAIL`) cannot access or load tenant dashboard data.

---

## 4. Automated Test Coverage Architecture

| Layer           | File Path                                                                  | Test IDs                 | Tags                                                                  | Covers                                                                                                                                                                                                                    |
| --------------- | -------------------------------------------------------------------------- | ------------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema          | `shared/api/schemas/dashboard.schema.ts`                                   | —                        | —                                                                     | Strict Zod v4 contracts for overview, `losses.segments`, `locations/`, `people/`, `people/locations/`, `people/categories/`                                                                                               |
| API Client      | `shared/api/admin/dashboardApi.ts`                                         | —                        | —                                                                     | Typed `DashboardApi` (JSON POST + binary XLSX export helpers)                                                                                                                                                             |
| Helper          | `shared/helpers/xlsxReader.ts`                                             | —                        | —                                                                     | Zero-dep XLSX reader (sheet name, rows, cell types/values, text-cell verification for `+380...` phones)                                                                                                                   |
| API Positive    | `tests/api/dashboard/dashboard.positive.api.spec.ts`                       | `[DSB-DASH-001..007]`    | `@dsb_crm_api`, `@smoke`, `@regression`, `@prod_safe`, `@positive`    | `losses.segments` (4 items, no `worked`), ranking DESC across 3 blocks + new paginated routes, 4 XLSX exports (headers, filters, full set vs pagination, phone text format, `—` placeholders), `#23494` funnel regression |
| API Negative    | `tests/api/dashboard/dashboard.negative.api.spec.ts`                       | `[DSB-DASH-008..010]`    | `@dsb_crm_api`, `@regression`, `@prod_safe`, `@negative`, `@security` | `401` unauthenticated, `403` Agent/HR/Contractor RBAC on dashboard & exports, invalid dates / unknown `client` UUIDs boundary behavior                                                                                    |
| Web Page Object | `tests/web/crm/pages/DashboardPage.ts`                                     | —                        | —                                                                     | Locators, runtime error guard (`pageerror`/`console.error`/`>=400`), tabs («Зміни», «Персонал»), filters, 4 export buttons, losses widget, funnel, staff table scroll                                                     |
| Web Positive    | `tests/web/crm/specs/dashboard/dashboard.positive.web.spec.ts`             | `[DSBCRM-DASH-001..005]` | `@dsb_crm`, `@smoke`, `@regression`, `@prod_safe`, `@positive`        | Fast single-session FE smoke (runtime zero-error + both tabs + 4 segments + no dropdown + legends), filter reload smoke, UI vs API ranking parity, 4 real XLSX downloads, multi-viewport staff horizontal scroll          |
| Web Negative    | `tests/web/crm/specs/dashboard/dashboard.negative.web.spec.ts`             | `[DSBCRM-DASH-006]`      | `@dsb_crm`, `@regression`, `@prod_safe`, `@negative`, `@security`     | Non-admin CRM role denied dashboard access                                                                                                                                                                                |
| Docs            | `tests/api/dashboard/README.md`, `tests/web/crm/specs/dashboard/README.md` | —                        | —                                                                     | Run Commands table + coverage summary                                                                                                                                                                                     |

---

## 5. Implementation Steps

- [x] **Step 1: Live Discovery on `dev`** — Verified `DSB_ADMIN_API_URL` and `DSB_CRM_WEB_URL` dashboard endpoints & DOM locators using `DSB_FORA_ADMIN_EMAIL`.
- [x] **Step 2: Build Shared API & XLSX Infrastructure** — Created `shared/api/schemas/dashboard.schema.ts`, `shared/api/admin/dashboardApi.ts`, and `shared/helpers/xlsxReader.ts`.
- [x] **Step 3: Author API Positive & Negative Specs** — Implemented `tests/api/dashboard/dashboard.{positive,negative}.api.spec.ts` (with `https://redmine.eco-n-tech.co.uk/issues/23505` & `#23504` in `test.describe`) + `tests/api/dashboard/README.md`.
- [x] **Step 4: Author Web Page Object & Specs** — Implemented `tests/web/crm/pages/DashboardPage.ts`, `tests/web/crm/specs/dashboard/dashboard.{positive,negative}.web.spec.ts` (with `https://redmine.eco-n-tech.co.uk/issues/23505` in `test.describe`), + `tests/web/crm/specs/dashboard/README.md`.
- [x] **Step 5: Run Live Verification on `dev`** — API: `10/10 passed (7.3s)`; Web: `6/6 passed (17.5s)` on `TEST_ENV=dev`.
- [x] **Step 6: Sync Registry, Wiki & Static Gates** — Passed `npm run registry:sync`, `npm run wiki:sync`, `npm run verify` (`0` errors, `0` warnings, `0` AST violations across 119 files), and `npm run test:infra` (`7/7 passed`).
- [x] **Step 7: Independent QA Code Review** — `qa-reviewer` audit completed; all 4 blockers, coverage gaps, and warnings fixed; 4 new AST rules added to `scripts/audit-tests.mjs` and `scripts/qa-orchestrator.py` upgraded; re-verified `10/10` API + `6/6` Web + `7/7` infra + `npm run verify` (`11/11` AST rules, `0` violations).

---

## 6. Findings & Discovered Weak Spots

- **Live DEV Verification (`2026-12-01`):** All `#23505` (FE) and `#23504` (BE) acceptance criteria + `#23494` regression checks passed on `dev` (`10/10` API in `7.3s`, `6/6` Web in `17.5s`, `0` console/page/network errors).
- **Staff Export Row 2 Metadata (`people/staff/export/`):** Row 2 uses `Компанія: Fora Head · Ростер станом на: DD.MM.YYYY · Сформовано: ...` (as-of roster snapshot) rather than `Період:`, matching the UI roster semantics.
- **RBAC Confirmed (`2026-12-01`):** Unlike `/billing` (`#23169`, Tenant Admin only), CRM Agent (`DSB_FORA_AGENT_EMAIL`) having read/export access (`200 OK`) to `/api/v1/tenants/dashboard/` is **expected by design**; HR and Contractor strictly receive `403 Forbidden`, and unauthenticated requests return `401` (Web redirects to `/login`).
- **Access Note:** Parent planning issues `#23481` and `#23315` returned `403 Forbidden` for the current Redmine API key (all actionable requirements and API contract were captured from `#23505`, `#23504`, `fe-contract-23504.md`, `#23494`, and `#23332`).
- **Environment Gate:** BE `#23504` (MR !144, `204c4b8`) and FE `#23505` are deployed on **`dev` only** (not on `staging`/`prod`).
