# E2E Shift Lifecycle — Implementation Plan

> **Source of Truth:** Single persistent context & progress tracker. Mark each step `[x]` immediately after verification; log all bugs/anomalies in Section 6.

- **Status:** `READY — Awaiting Go-Ahead`
- **Created:** `2026-11-28` | **Env:** `dev` (portable to `staging`; blocked on `prod` via `@mutating`)
- **Goal:** Fast, reliable cross-system integration tests for the full vacancy & shift lifecycle (**HR ↔ CRM ↔ DS iOS**), with deep data-integrity telemetry to catch bugs/weak spots, centralized timing config, automatic contractor deletion, and tracked on-demand order cleanup.

---

## 1. Decisions Log

| Area                       | Decision                                                                                                                                        | Notes                                                                                                                                                                        |
| :------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Test location**          | `tests/e2e/<feature>/`                                                                                                                          | Separate from `tests/mobile/` & `tests/web/`. Spec: `tests/e2e/shift-lifecycle/full-shift-flow.positive.e2e.spec.ts`.                                                        |
| **E2E runner**             | WDIO (`config/wdio.e2e.conf.ts`)                                                                                                                | Controls real iPhone via Appium; executes HR/CRM steps via typed API controllers (`@shared/api/*`).                                                                          |
| **HR & CRM layer**         | **API-first** (no Web UI)                                                                                                                       | Fast, zero browser flake, full JSON payload inspection.                                                                                                                      |
| **Fast pure-API spec**     | `tests/api/shift-lifecycle/full-shift-flow.positive.api.spec.ts`                                                                                | Runs full backend lifecycle without iPhone for rapid functional checks.                                                                                                      |
| **Step 6 (confirm shift)** | **HR** (`contact-person`)                                                                                                                       | CRM admin confirmation deferred to backlog.                                                                                                                                  |
| **Contractor cleanup**     | **Auto-delete** in `afterEach`                                                                                                                  | Pre-cleanup + `CleanupRegistry` → `DELETE /v1/users/crm/contractors/{id}/`.                                                                                                  |
| **Order cleanup**          | **Keep orders after test**; track in `logs/created-test-orders.json`                                                                            | Kept so user can visually verify completed/agreed result. Bulk-delete on demand via `npm run cleanup:orders -- --env=dev` (Django Admin hard-delete + `/archive/` fallback). |
| **Shift timing**           | Dynamic **today**, starts in `SHIFT_START_OFFSET_MINUTES` (default `1` min)                                                                     | Enables immediate shift start. Exact backend start window verified in Phase 0.                                                                                               |
| **Central timing config**  | `config/shiftTestConfig.ts` + optional `.env` overrides                                                                                         | Single source of truth across all shift tests.                                                                                                                               |
| **Active shift hold**      | Default `15s` (`SHIFT_WORK_HOLD_SECONDS=15`)                                                                                                    | Via `holdActiveShift(seconds)` helper (Allure step + heartbeat; zero `driver.pause()`).                                                                                      |
| **IDs & Tags**             | `[API-SHIFT-001]` (`@ds_api @regression @mutating @positive @orders`)<br>`[E2E-SHIFT-001]` (`@e2e @ds @regression @mutating @positive @orders`) | Auto-synced into `docs/test-registry.{md,json}`.                                                                                                                             |

---

## 2. Centralized Timing Config (`config/shiftTestConfig.ts`)

| Env Var / Key                | Default | Purpose                                                                                       |
| :--------------------------- | :------ | :-------------------------------------------------------------------------------------------- |
| `SHIFT_START_OFFSET_MINUTES` | `1`     | Minutes from `now` to shift `date_start` (today, immediate start).                            |
| `SHIFT_DURATION_HOURS`       | `4`     | Planned shift duration in vacancy.                                                            |
| `SHIFT_DAYS_COUNT`           | `1`     | Number of shift days (`1` = today only; `2+` for multi-day tests).                            |
| `SHIFT_WORK_HOLD_SECONDS`    | `15`    | Seconds contractor stays in `working` before `stop` (easily switched to `60`/`120` globally). |

---

## 3. Flow & Backend State Machine

| Step                   | Actor / Layer           | Action                                                                                                                        | Endpoint                                                                                                     | Expected DB Status                                                   |
| :--------------------- | :---------------------- | :---------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------- |
| **0. Setup**           | CRM API                 | Pre-cleanup Contractor 1/2 by phone, register with valid city & leaf category                                                 | `DELETE /v1/users/crm/contractors/{id}/` → `POST /v1/users/contractor/`                                      | `contractor.id` created                                              |
| **1. Vacancy**         | HR API                  | HR OTP login (`HR_PHONE`/`HR_OTP`), create today's vacancy (`now + offset`), log `orderId` to `logs/created-test-orders.json` | `POST /v1/users/contact-person/otp/{request,verify}/` → `POST /v1/orders/external/` (+ `/shifts/` if needed) | `order.status`: `pre_moderation` / `moderation`                      |
| **2. Moderation**      | CRM API (Agent)         | Approve vacancy moderation                                                                                                    | `POST /v1/orders/external/{id}/change-status/` (`status: "active"`, `confirm: true`)                         | `order.status`: `active`                                             |
| **3. Apply**           | DS iOS / Contractor API | Find vacancy, apply to shift                                                                                                  | DS UI / `POST /v1/orders/contractor/shifts/apply/`                                                           | `contractor_shift.status`: `applied`                                 |
| **4. Confirm apply**   | HR API                  | Approve contractor application                                                                                                | `PATCH /v1/orders/open-shift/{id}/open/` (`assign: [...]`)                                                   | `contractor_shift.status`: `assigned` _(watch for `security_check`)_ |
| **5. Work shift**      | DS iOS / Contractor API | Start shift → hold `SHIFT_WORK_HOLD_SECONDS` → stop → send for review                                                         | DS UI / `POST /v1/orders/contractor/shifts/{id}/transit/` (`start` → `stop` → `report`)                      | `assigned` → `working` → `completed` → `reported`                    |
| **6. Confirm shift**   | HR API                  | Confirm completed shift                                                                                                       | `POST /v1/users/contact-person/orders/contractor-shift/{id}/status/` (`status: "agreed"`)                    | `contractor_shift.status`: `agreed`                                  |
| **7. Audit + Cleanup** | API                     | Verify metrics & counters; delete contractor only (`CleanupRegistry`); keep tracked order                                     | `GET /v1/users/contractor/me/`, `DELETE /v1/users/crm/contractors/{id}/`                                     | Contractor deleted (`check-phone: false`); order preserved           |

---

## 4. Data Integrity & Bug-Hunting Checkpoints (`E2eTelemetry`)

Attach JSON report to Allure after every run:

1. **State Machine:** Exact transitions (`moderation` → `active`, `applied` → `assigned` → `working` → `completed` → `reported` → `agreed`); flag unexpected states (`security_check`, `refused_auto`).
2. **Short-Shift Timing & Billing (10–15s risk zone):** Validate `contractor_date_start < contractor_date_end`, UTC/Kyiv timezone consistency, `work_time`, `pause_time`, `extra_time`, `paid_time`, `to_pay`, `is_started`, `is_ended`, `is_overdue` (catch rounding bugs, `NaN`, negative durations, false `is_overdue`).
3. **Cross-System Parity:** Title, category, address, rate (`hourly_rate`/`shift_cost`), shift window match across HR API, CRM API, and DS iOS UI; verify profile counter increments (`accepted_offers_count`, `completed_shifts_count`, `total_earned`).
4. **Sync Latency SLA:** Measure delay from CRM moderation to vacancy visibility in `GET /v2/orders/order/open/` and iOS UI; note if pull-to-refresh is required.
5. **Delete-After-Agreed Integrity:** Verify `DELETE /v1/users/crm/contractors/{id}/` succeeds when an `agreed` shift exists (no FK `PROTECT` crash) and check how the kept order behaves afterward.

---

## 5. Execution Checklist

### Phase 0: API Discovery & Spike on `dev`

- [ ] **0.1** Verify HR OTP login (`HR_PHONE`/`HR_OTP`) via `POST /v1/users/contact-person/otp/{request,verify}/` and fetch `company_id` from `GET /v1/users/contact-person/me/`.
- [ ] **0.2** Identify minimal valid payload for `POST /v1/orders/external/` (today's shift, `now + 1 min`) and verify allowed start window for `transit: start`.
- [ ] **0.3** Verify moderation (`change-status`), HR confirm apply (`open-shift/{id}/open`), shift transitions (`start`/`stop`/`report`), and HR confirm shift (`status: "agreed"`).
- [ ] **0.4** Verify `DELETE /v1/users/crm/contractors/{id}/` with an `agreed` shift + Django Admin order deletion mechanism (`DJANGO_ADMIN_URL` + `/archive/` fallback).
- [ ] **0.5** Record all backend findings/quirks in Section 6.

### Phase 1: `tests/e2e/` Infra + Timing Config + Order Tracker

- [ ] **1.1** Add `SHIFT_START_OFFSET_MINUTES`, `SHIFT_DURATION_HOURS`, `SHIFT_DAYS_COUNT`, `SHIFT_WORK_HOLD_SECONDS` to `config/env.ts` and create `config/shiftTestConfig.ts`.
- [ ] **1.2** Create `shared/helpers/orderTracker.ts` (`logs/created-test-orders.json`) and `shared/helpers/shiftHold.ts` (`holdActiveShift(seconds)`, zero `driver.pause()`).
- [ ] **1.3** Create `config/wdio.e2e.conf.ts` (`specs: ['../tests/e2e/**/*.e2e.spec.ts']`).
- [ ] **1.4** Wire `test:e2e` & `cleanup:orders` in `package.json`, `e2e`/`@e2e` in `scripts/run-tests.mjs` & `scripts/generate-test-registry.mjs`, and `tests/e2e/**/*.ts` in `eslint.config.mjs`.
- [ ] **1.5** Update `tests/README.md` with `tests/e2e/` and `npm run cleanup:orders`.
- [ ] **1.6** Run `npm run typecheck && npm run lint && npm run registry:check`.

### Phase 2: Shared API Controllers, Zod Schemas, Telemetry & Bulk Order Cleanup

- [ ] **2.1** Add `loginHrWithOtp()` + `createHrAuthManager()` to `shared/api/admin/authApi.ts`.
- [ ] **2.2** Create `shared/api/schemas/order.schema.ts` and `shared/api/schemas/shift.schema.ts`.
- [ ] **2.3** Create `shared/api/admin/ordersApi.ts` (HR create using `shiftTestConfig`, CRM moderate, get details, archive, auto-record in `orderTracker`).
- [ ] **2.4** Create `shared/api/admin/shiftsApi.ts` (open shifts, contractor apply, HR assign, `transit`, HR confirm `agreed`, shift details).
- [ ] **2.5** Create `shared/api/admin/djangoAdminCleanupApi.ts` and CLI `scripts/cleanup-test-orders.ts` (`npm run cleanup:orders -- --env=dev [--dry-run]`).
- [ ] **2.6** Create `shared/helpers/e2eTelemetry.ts` (state snapshots, latency metrics, billing/time anomaly checks, Allure JSON attachment).

### Phase 3: Fast Pure-API Flow (`[API-SHIFT-001]`)

- [ ] **3.1** Implement `tests/api/shift-lifecycle/full-shift-flow.positive.api.spec.ts` (`[API-SHIFT-001]`) covering Steps 0–7 with `shiftTestConfig`, `E2eTelemetry`, contractor auto-delete, and order tracking.
- [ ] **3.2** Run `npm run run:tests -- --env=dev --spec=tests/api/shift-lifecycle/full-shift-flow.positive.api.spec.ts` and inspect telemetry output.
- [ ] **3.3** Log findings/bugs in Section 6.

### Phase 4: DS iOS Screen Objects

- [ ] **4.1** Capture live iPhone dumps (`npm run dump:ds`) for: vacancies list, vacancy details + apply, "My Shifts", active shift (start / stop / send for review).
- [ ] **4.2** Implement `tests/mobile/ds/screens/{VacanciesScreen,VacancyDetailsScreen,MyShiftsScreen,ActiveShiftScreen}.ts` (`~id` → predicate → class chain; zero XPath, zero `driver.pause()`).

### Phase 5: Cross-System Hybrid E2E (`[E2E-SHIFT-001]`)

- [ ] **5.1** Implement `tests/e2e/shift-lifecycle/full-shift-flow.positive.e2e.spec.ts` (`[E2E-SHIFT-001]`): HR/CRM via API + contractor actions via real iPhone UI + `holdActiveShift()` + `E2eTelemetry` + contractor auto-delete + order tracking.
- [ ] **5.2** Run on real iPhone (`npm run run:tests -- --env=dev --spec=tests/e2e/shift-lifecycle/full-shift-flow.positive.e2e.spec.ts`) and inspect Allure report & telemetry.
- [ ] **5.3** Log findings/bugs in Section 6.

### Phase 6: Verification, Review & Close

- [ ] **6.1** Run `npm run registry:sync && npm run imports:check && npm run lint && npm run typecheck`.
- [ ] **6.2** Run 5-axis `qa-reviewer` audit.
- [ ] **6.3** Move plan `plans/active/` → `plans/done/` and commit via `git-commit`.

---

## 6. Findings & Discovered Weak Spots

_(Populated during Phases 0–5.)_

---

## 7. Backlog (Post-Baseline)

- Shift confirmation via CRM (Agent/Supervisor instead of HR)
- Multi-day shifts (`SHIFT_DAYS_COUNT > 1`) & longer holds (`SHIFT_WORK_HOLD_SECONDS = 60 / 120`)
- HR refuses contractor application (`refused`) / contractor withdraws (`withdrawn`)
- Shift pause & resume (`paused` → `working`) / dispute (`compliance`)
- Negative/boundary cases (apply to unmoderated order, duplicate apply, start before assignment)
- Multi-viewport visual/responsive QA audit of HR & CRM web portals via `responsively` MCP (Desktop + Tablet + Mobile, verifying kept test orders, shift tables, modals)
