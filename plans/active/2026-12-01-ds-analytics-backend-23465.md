# DS Product Analytics Backend (`#23465` BE / `#23500` Mobile) — Requirements Map & QA Automation Plan

> **Source of Truth:**
>
> - Primary (BE): Redmine [#23465](https://redmine.eco-n-tech.co.uk/issues/23465) (`QA`, `High`, `Release V22`, MR `!656`, branch `issue-23465`)
> - Paired (Mobile iOS): Redmine [#23500](https://redmine.eco-n-tech.co.uk/issues/23500) (`Reopened`, `High`, `Mobile V1.7.8`, build `1.7.8 (376)`) — see mobile E2E plan [2026-11-30-ds-mobile-analytics-23500.md](./2026-11-30-ds-mobile-analytics-23500.md)
> - Code Review Handoff: Attachment `#30346` (`mr656-agent-handoff.md`) + Journals `#124617`, `#124702`, `#124704`, `#124708`, `#124713`, `#124720`, `#124725`, `#124734` + `#23500` Journal `#124804` (19 BA/Dev decisions)
> - Specifications (6 Google Docs):
>     1. `install_session`: https://docs.google.com/document/d/1rBxLJ4vZ7etimbtqJjcUdbd0MAJ-_MvqPUBN4LFLbl0/edit?usp=sharing
>     2. `session_onboarding`: https://docs.google.com/document/d/1s5zpekfUkLxRu2KcE-vDir3He_UE58Feb4LhOACvTfk/edit?usp=sharing
>     3. `session_search` & `session_search_action`: https://docs.google.com/document/d/1BcdhEZIXuDkgd0KSq_0yP1FcbnJ7hJ7i4ja8yE51Ncs/edit?usp=sharing
>     4. `session_jdp` & `session_jdp_action`: https://docs.google.com/document/d/1VKZRi95vr6GiTeoBxcKZl2-RnLH2MD7UM1Ev67qQq4g/edit?usp=sharing
>     5. `session_apply` & `session_apply_status`: https://docs.google.com/document/d/1gvI07-FQXtlry0qRFDFh4m7-NWqUw_DSPq2eDrDc1zQ/edit?usp=sharing
>     6. `session_action`: https://docs.google.com/document/d/1d5aM_8ffkTK0mvQhwhZ6KzPwAL7kpsoX0gqvyLyLpCo/edit?usp=sharing
>
> **Status:** `IN PROGRESS — 13/13 API & Django Admin Tests Passing on DEV (DB-only items pending read-only SQL/fixture access)`
> **Created:** `2026-12-01` | **Updated:** `2026-12-01` | **Target Env:** `dev` (`ADMIN_API_URL` + `DJANGO_ADMIN_URL` + `CRM_WEB_URL`)
> **Issue Traceability Rule (Mandatory):** Every automated spec created or updated from this plan MUST include `https://redmine.eco-n-tech.co.uk/issues/23465` (and `#23500` where paired with Mobile) directly in its `test.describe(...)` / `describe(...)` title.

**Goal:** Build a complete, checkable requirements map for all 9 new analytics tables, `analytics_user_installs` extensions, `POST /api/v1/analytics/sessions/events/`, and `POST /api/v1/orders/contractor/shifts/apply/` analytics hooks on До Справи (`#23465`), then cover all testable requirements with deterministic API + DB/Admin + E2E automated tests.

**Architecture:** API-first verification via typed `AnalyticsApi`, `ShiftsApi`, `OrdersApi`, and `DjangoAdmin` readback (where exposed on `dev`) under `tests/api/analytics/`, paired with existing mobile Proxyman E2E specs under `tests/e2e/analytics/`. All mutating tests use `DS_CONTRACTOR_2_PHONE`/`DS_CONTRACTOR_3_PHONE` or fresh UUID `install_id`s and clean up created orders/shifts via `CleanupRegistry`.

**Tech Stack:** Playwright Test (API + optional Django Admin Web readback), TypeScript (strict), Zod v4, `HttpClient`, `CleanupRegistry`.

---

## Global Constraints & Contract Decisions (Overrides over Google Docs)

1. **`session_id` everywhere** (`#124617`, `#124713`, `#124804` #4): Always equals the app session UUID from `install_session` across all tables (overrides older Google Doc text about separate search session IDs).
2. **`flags` bitmask convention:** Powers of 2 combined via bitwise OR (`0` = none). `1 = error` and `2 = success` are mutually exclusive.
3. **Client-generated UUIDs** (`#124702`, `#124804` #15): Mobile generates `session_id`, `search_id`, `jdp_id`, `action_id`, and `event_id`.
4. **Mandatory `event_id` (UUID)** (`#124734`, `mr656-agent-handoff.md`): Required ONLY on `session_jdp_action` and `session_search_action` to prevent same-second data loss while preserving retry idempotency.
5. **Rate limits** (`#124720`, `mr656-agent-handoff.md`): `30 req/min` per `install_id` and `120 req/min` per IP (`429`). Max `50` events per batch.
6. **AllowAny ingest** (`#124720`): `POST /api/v1/analytics/sessions/events/` accepts unauthenticated requests AND expired/invalid JWTs (never fails with `401/403` on expired token).
7. **Legacy analytics untouched** (`#124720`): Existing `analytics_user_installs`, `analytics_appsflyer_attributions`, `install_google_play_attribution`, `order_order` + `order_ordershift`, `user_contractor` / `user_user`, and old dashboard continue working in parallel.

---

## Review Focus (Top 5 Failure Modes to Pin with Tests)

1. **Same-second event drop with `data: null`:** Two distinct `click_input_keyword` (`data: null`) or two `action_type=8` (Apply success, different `data.apply_id`) sent in the exact same ISO second must BOTH persist (`accepted: 2`), whereas duplicate `event_id` **within one batch** must reject the 2nd item individually.
2. **Company red-flag apply contract (`company_flagged`):** `POST /api/v1/orders/contractor/shifts/apply/` must return `200`, keep `shift_id` in `detail`, **exclude** `shift_id` from `applies`, still write 1 `session_apply` row, and record `[applied, refused_auto]` in `session_apply_status`.
3. **Late `install_session` `end_date` flag freeze:** When `end_date` arrives after session end (e.g. next launch), BE must accept it, NOT recalculate bits `1/2/4`, and preserve `source`/`utm_*` write-once values.
4. **Partial batch isolation & schema safety:** One malformed event (missing `event_id`, unknown `table`, invalid enum, invalid UUID, bad ISO date) must be listed in `rejected: [{index, errors}]` while all valid events in the same batch still succeed (`accepted > 0`) with zero `500` errors.
5. **Non-mutating status hook completeness:** Order deactivation and CRM bulk shift reassignment (not just contractor apply/withdraw) must append new rows to `session_apply_status` without overwriting prior status history.

---

## Master Requirements Map (Verification Checklist)

> Legend: `[x]` = Already covered by passing automated test or verified live | `[ ]` = Needs verification / automated test coverage

### A. Ingestion Endpoint, Headers, Auth, Batching & Throttling (`POST /api/v1/analytics/sessions/events/`)

- [x] **REQ-ING-01 (Endpoint & Response Shape):** `POST /api/v1/analytics/sessions/events/` accepts `{"events": [...]}` and returns `200` with `{"accepted": <int>, "rejected": [{"index": <int>, "errors": {...}}]}`. _(Verified: `[API-ANALYTICS-001]`)_
- [x] **REQ-ING-02 (Required `X-Install-ID`):** Missing or non-UUID / SQLi `X-Install-ID` returns `400` with no server stack trace leak. _(Verified: `[API-ANALYTICS-003]`)_
- [x] **REQ-ING-03 (AllowAny + Expired JWT Resilience):** Requests with no `Authorization` header OR expired/invalid `Authorization: Bearer ...` are still accepted (`200`). _(Verified: `[API-ANALYTICS-003]`)_
- [x] **REQ-ING-04 (Optional Headers Parsing):** `X-Session-ID`, `X-App-Version`, `X-OS-Type` (`ios`/`android`), `X-AppsFlyer-ID` are accepted; `install_id` is taken from `X-Install-ID` header (not required in event body). _(Verified: `[API-ANALYTICS-001]`, `[API-ANALYTICS-004]`)_
- [x] **REQ-ING-05 (Batch Size Boundaries — BVA):**
    - [x] Empty `events: []` or missing `events` / non-array payload → `400` (no `500`). _(Verified: `[API-ANALYTICS-013]`)_
    - [x] Exact boundary `50` valid events → `200`, `accepted: 50`, `rejected: []`. _(Verified: `[API-ANALYTICS-008]`)_
    - [x] Overflow `51` events → `400`/`422`, no `500`. _(Verified: `[API-ANALYTICS-003]`)_
- [x] **REQ-ING-06 (Partial Batch Rejection):** Valid + invalid events in the same batch → valid events accepted (`accepted: N`), invalid events reported in `rejected` with exact 0-based `index` and error details. _(Verified: `[API-ANALYTICS-002]`, `[API-ANALYTICS-012]`, `[API-ANALYTICS-013]`)_
- [x] **REQ-ING-07 (Unknown / Read-Only Table Rejection):** Sending `table: "session_apply"`, `table: "session_apply_status"`, or unknown `table: "nonexistent_table"` rejects each event per-item (`errors.table`) without failing valid sibling events. _(Verified: `[API-ANALYTICS-012]`)_
- [x] **REQ-ING-08 (Rate Limiting — `30 req/min` per `install_id`, `120 req/min` per IP):** Sending `>30` requests within 60s for a dedicated synthetic `X-Install-ID` triggers `429 Too Many Requests` without blocking an independent `X-Install-ID`. _(Verified: `[API-ANALYTICS-014]`)_

### B. `analytics_user_installs` Extensions & Legacy Table Regression

- [x] **REQ-INS-01 (`last_version` Update on Any Request):** Sending `X-App-Version` header on analytics AND non-analytics (`POST /v1/orders/contractor/shifts/apply/`) requests updates `analytics_user_installs.last_version` in DB (verified via Django Admin `/analytics/userinstall/<uuid>/change/`). _(Verified: `[API-ANALYTICS-004]`, `[API-ANALYTICS-009]`)_
- [ ] **REQ-INS-02 (`date_contract_status_signed` Write-Once):** Field confirmed present on `analytics_user_installs` in DEV Django Admin; write-once contract signing transition requires a Dubidoc signing fixture / SQL check.
- [ ] **REQ-INS-03 (Migration `0006` Backfill):** Existing signed Dubidoc contractors backfill check requires read-only SQL verification on `dev`.
- [x] **REQ-INS-04 (Legacy Analytics Regression):** `analytics_user_installs` records cleanly via Django Admin alongside new session ingestion; existing order/shift flows unaffected. _(Verified: `[API-ANALYTICS-004]`, `[API-ANALYTICS-009]`, `[API-ANALYTICS-010]`)_

### C. Table 1: `install_session`

- [x] **REQ-SES-01 (Start & Upsert End):** Sending `install_session` at session start (`end_date: null`) and again with same `session_id` + `end_date` succeeds (`accepted: 1, rejected: []`). _(API verified: `[API-ANALYTICS-001]`, `[API-ANALYTICS-004]`; DB row inspection pending SQL access)_
- [ ] **REQ-SES-02 (BE-Computed Flags `1`, `2`, `4` + Client Flags `8`, `16`):** API accepts client bits `8`/`16` (`flags: 8, 16, 24`); stored DB bitmask `1/2/4` at session end requires read-only SQL check (table not registered in Django Admin).
- [x] **REQ-SES-03 (Multiple `end_date` Updates Within 30m Window):** Re-sending `install_session` with a newer `end_date` accepted (`accepted: 1, rejected: []`). _(API verified: `[API-ANALYTICS-004]`)_
- [x] **REQ-SES-04 (Late `end_date` Recovery & Flag Freeze):** Delayed `end_date` (48h old session) accepted cleanly (`accepted: 2, rejected: []`); exact frozen `1/2/4` bitmask requires SQL check. _(API verified: `[API-ANALYTICS-004]`)_
- [ ] **REQ-SES-05 (Missing `end_date`):** Stored `end_date IS NULL` for unclosed session requires SQL check.
- [ ] **REQ-SES-06 (`source` & `utm_*` Write-Once + AppsFlyer Fallback):** API accepts `open_app`/`push`/`deep_link` + explicit & null `utm_*` (`[API-ANALYTICS-004]`); write-once & AppsFlyer fallback stored values require SQL check.
- [ ] **REQ-SES-07 (`data` Auto-Population):** Stored `{"current_version", "os_type"}` in `install_session.data` requires SQL check.
- [ ] **REQ-SES-08 (Mobile Gap Tracking — `#23500` BUG-1):** Live iOS `1.7.8 (376)` does NOT emit `install_session` yet (`[E2E-ANALYTICS-004]` red on BUG-1 until fixed in `#23500`).

### D. Table 2: `session_onboarding`

- [x] **REQ-ONB-01 (Separate Show & Finish Rows):** `action_id = 1` (Show) and `action_id = 2` (Finish) accepted as separate rows. _(Verified: `[API-ANALYTICS-001]`, `[API-ANALYTICS-005]`, `[E2E-ANALYTICS-003]`)_
- [x] **REQ-ONB-02 (Idempotency Key):** Retrying identical `(session_id, step_name, action_id, date)` returns `accepted: 2, rejected: []`. _(Verified: `[API-ANALYTICS-005]`)_
- [x] **REQ-ONB-03 (All Placements & `flags`):** Accepts `Onboarding`, `Serp`, `Map`, `JDP` and `flags` `0/1/2`; rejects invalid `action_id = 3` (`errors.action_id`). _(Verified: `[API-ANALYTICS-005]`, `[API-ANALYTICS-013]`)_
- [x] **REQ-ONB-04 (All 20 Spec Steps & `data.value` Enums):** All 20 steps (8 Onboarding + 8 SERP/Map + 4 JDP) with Show + Finish + `data.value` enums accepted (`accepted === chunk.length, rejected: []`). _(Verified: `[API-ANALYTICS-005]`)_

### E. Tables 3 & 4: `session_search` & `session_search_action`

- [x] **REQ-SRC-01 (`session_search` Core Contract):** Accepts `type` ∈ `serp` | `map`, nullable `keyword` / `region`, `result_total >= 0` (or `null` on error), `flags` bitmask (`0/1/2/4/8`). _(Verified: `[API-ANALYTICS-001]`, `[API-ANALYTICS-006]`)_
- [x] **REQ-SRC-02 (`session_search` Edge Cases & Validation):** `result_total = 0` (`flags: 14`), error + `result_total: null` (`flags: 5`), invalid `type: "list"` (`errors.type`), negative `result_total: -1` (`errors.result_total`), and `search_id` retry idempotency all verified. _(Verified: `[API-ANALYTICS-006]`, `[API-ANALYTICS-013]`)_
- [x] **REQ-SRC-03 (`session_search_action` All 8 Types + `data.order_id`):** All 8 types (incl. `click_on_map` with `data.order_id`) accepted; unknown `type` rejected (`errors.type`). _(Verified: `[API-ANALYTICS-006]`, `[API-ANALYTICS-013]`)_
- [x] **REQ-SRC-04 (`session_search_action` `event_id` Idempotency & Same-Second Safety):**
    - [x] Two distinct `event_id`s in the exact same second (two identical `click_input_keyword` with `data: null`) → `accepted: 6, rejected: []`. _(Verified: `[API-ANALYTICS-002]`)_
    - [x] Cross-request retry with same `event_id` → `accepted: 2, rejected: []`. _(Verified: `[API-ANALYTICS-002]`)_
    - [x] **Duplicate `event_id` within the SAME batch** → 1st accepted, 2nd rejected per-event (`index: 1`, `errors.event_id: ["Duplicate event_id in batch."]`). _(Verified: `[API-ANALYTICS-012]`)_
    - [x] Missing `event_id` → rejected per-event while rest of batch succeeds. _(Verified: `[API-ANALYTICS-002]`)_
- [ ] **REQ-SRC-05 (Mobile Gap Tracking — `#23500` BUG-2):** Live iOS `1.7.8 (376)` does NOT emit `session_search` (`type: "map"`) on SERP → Map switch (`[E2E-ANALYTICS-001]` red on BUG-2 until fixed in `#23500`).

### F. Tables 5 & 6: `session_jdp` & `session_jdp_action`

- [x] **REQ-JDP-01 (`session_jdp` Core Contract):** Accepts `jdp_id`, `session_id`, `order_id`, linked or `null` `search_id`, `flags` (`4`, `8`, `16`, `20`, `24`), no `shift_id`. _(Verified: `[API-ANALYTICS-001]`, `[API-ANALYTICS-006]`, `[API-ANALYTICS-009]`)_
- [ ] **REQ-JDP-02 (BE-Computed Bit `2` — Jooble Vacancy):** Requires a Jooble-sourced `order_id` fixture + read-only SQL check.
- [x] **REQ-JDP-03 (`session_jdp` Retry Idempotency):** Re-sending same `jdp_id` returns `accepted: 2, rejected: []`. _(Verified: `[API-ANALYTICS-006]`)_
- [x] **REQ-JDP-04 (`session_jdp_action` All 10 `action_type` Values):** All 10 (`1..10`, incl. `6` Shift selected & `8` Apply success) accepted; `0` and `11` rejected (`errors.action_type`). _(Verified: `[API-ANALYTICS-006]`, `[API-ANALYTICS-013]`)_
- [x] **REQ-JDP-05 (`session_jdp_action` `event_id` Idempotency & Same-Second Multi-Shift Safety):**
    - [x] Two same-second `action_type=8` (different `event_id` & `data.apply_id`) and two same-second `action_type=4` (`data: null`) all accepted (`accepted: 6`). _(Verified: `[API-ANALYTICS-002]`, `[API-ANALYTICS-009]`)_
    - [x] Duplicate `event_id` in same batch → 1st accepted, 2nd rejected per-event (`index: 3`, `errors.event_id`). _(Verified: `[API-ANALYTICS-012]`)_
    - [x] Cross-request retry with same `event_id` → idempotent (`accepted: 2, rejected: []`). _(Verified: `[API-ANALYTICS-002]`)_
    - [x] Missing `event_id` → rejected per-event while rest of batch succeeds. _(Verified: `[API-ANALYTICS-002]`)_

### G. Tables 7 & 8: `session_apply` & `session_apply_status` + `POST /api/v1/orders/contractor/shifts/apply/`

- [x] **REQ-APP-01 (Apply Endpoint Contract — Single & Multi-Shift):**
    - [x] Accepts optional `jdp_id` + `X-Session-ID` + `X-Install-ID` + `X-App-Version`.
    - [x] Preserves legacy `detail` AND returns `"applies": [{"shift_id", "apply_id"}]` with 2 distinct pairs for 2-shift apply.
    - [x] Backward-compatible when `jdp_id` and analytics headers are omitted. _(Verified: `[API-ANALYTICS-009]`, `[API-ANALYTICS-010]`)_
- [ ] **REQ-APP-02 (Company Red-Flag Edge Case — `company_flagged`):** Requires a red-flagged company/contractor fixture on `dev` + SQL check for `[applied, refused_auto]` in `session_apply_status`.
- [x] **REQ-APP-03 (Auto-Confirm & Security-Check Shifts):** Fresh unsigned contractor shifts landing in `security_check` remain present in `applies` response array. _(Verified: `[API-ANALYTICS-009]`, `[API-ANALYTICS-010]`)_
- [x] **REQ-APP-04 (`session_apply_status` Deactivation Hook — API Side):** Order deactivation via CRM (`changeOrderStatusAsCrm(id, 'deactivated', true)`) transitions order to `cancelled` and transitions contractor shift cleanly without `5xx`. _(API verified: `[API-ANALYTICS-010]`; append-only DB rows & CRM bulk reassign require SQL check)_
- [ ] **REQ-APP-05 (Failed / Unauthorized Apply):** Negative apply check (`401`/`400`) does not create `session_apply` rows (auth/validation covered in `tests/api/shift-lifecycle/`).

### H. Table 9: `session_action`

- [x] **REQ-ACT-01 (4 Bottom Tab Events & Flags):** All 4 tab types (`click_search_tab`, `click_tasks_tab`, `click_shift_tab`, `click_profile_tab`) accepted with `flags: 6`. _(Verified: `[API-ANALYTICS-001]`, `[API-ANALYTICS-007]`, `[E2E-ANALYTICS-001]`)_
- [x] **REQ-ACT-02 (`action_id` PK Idempotency & Validation):** Re-sending same `action_id` returns `accepted: 1, rejected: []`; invalid UUID `action_id` and unknown `type` rejected per-event (`errors.action_id`, `errors.type`). _(Verified: `[API-ANALYTICS-007]`, `[API-ANALYTICS-013]`)_

### I. Out of Scope (Next Iteration — Do Not Test Yet)

- `push_sent`, `push_open`, `session_banner_action`, `session_auth`, `session_auth_action`, contract signing funnel events, post-apply interactions in Tasks tab, `job_statistics`, `cost`, full onboarding flows, unifying `install_id`/`user_id`/`contractor_id`.

---

## Automated Test Coverage Architecture

| Layer        | File Path                                                          | Test IDs                             | Tags                                                                                  | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------ | ------------------------------------------------------------------ | ------------------------------------ | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema       | `shared/api/schemas/analytics.schema.ts`                           | —                                    | —                                                                                     | Strict Zod v4 contracts for all 7 client tables + `rejected` item shape (`index`, `errors`) + `applyShiftResponseSchema` (`detail` + `applies`)                                                                                                                                                                                                                                                                                                                                                                             |
| API Client   | `shared/api/admin/analyticsApi.ts`                                 | —                                    | —                                                                                     | `sendSessionEvents`, `probeRaw`, `X-AppsFlyer-ID` support                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| API Client   | `shared/api/admin/shiftsApi.ts`                                    | —                                    | —                                                                                     | Extend `applyToShiftsAsContractor` to accept `shiftIds[]`, optional `jdpId`, and analytics headers (`X-Install-ID`, `X-Session-ID`, `X-App-Version`)                                                                                                                                                                                                                                                                                                                                                                        |
| API Positive | `tests/api/analytics/session-analytics.positive.api.spec.ts`       | `[API-ANALYTICS-001, 002, 004..008]` | `@ds_api`, `@smoke`, `@regression`, `@positive`, `@mutating`, `@orders`               | `001` 7-table batch (+`install_session`); `002` same-second `event_id` (incl. `data: null` & 2× `action_type=8`) + cross-request retry + partial reject; `004` `install_session` start/end/re-end/late-end + UTM/source + `last_version` update; `005` all 20 `session_onboarding` steps + retry idempotency; `006` all 8 `session_search_action` + `result_total=0/null` + all 10 `session_jdp_action` + `session_jdp` bit 16; `007` `session_action` 4 tabs + `action_id` PK retry; `008` exact `50`-event batch boundary |
| API Positive | `tests/api/analytics/session-apply-analytics.positive.api.spec.ts` | `[API-ANALYTICS-009, 010]`           | `@ds_api`, `@regression`, `@positive`, `@mutating`, `@orders`                         | `009` multi-shift apply with `jdp_id` + `X-Session-ID` returns `detail` + distinct `applies[{shift_id, apply_id}]`, updates `last_version` on non-analytics request, & feeds `action_type=8`; `010` apply without `jdp_id` backward-compat + CRM order deactivation (`cancelled`) & shift status transition                                                                                                                                                                                                                 |
| API Negative | `tests/api/analytics/session-analytics.negative.api.spec.ts`       | `[API-ANALYTICS-003, 012..014]`      | `@ds_api`, `@regression`, `@negative`, `@boundary`, `@security`, `@mutating`, `@auth` | `003` missing/SQLi `X-Install-ID`, `51`-event overflow, expired JWT accepted (`accepted: 1`); `012` duplicate `event_id` **in same batch** rejected per-item + unknown/BE-only `table` (`session_apply`, `session_apply_status`); `013` invalid enums/ranges/non-array/empty `events`; `014` `30 req/min` per-`install_id` throttle (`429`) on isolated synthetic UUID                                                                                                                                                      |
| E2E Mobile   | `tests/e2e/analytics/*.positive.e2e.spec.ts`                       | `[E2E-ANALYTICS-001..004]`           | `@ds`, `@e2e`, `@regression`, `@positive`, `@prod_safe`                               | Existing live iPhone + Proxyman suite (`002`, `003` passing; `001` & `004` pin `#23500` BUG-1 & BUG-2)                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Docs         | `tests/api/analytics/README.md`                                    | —                                    | —                                                                                     | Updated Run Commands table + full 13-test `[API-ANALYTICS-001..010, 012..014]` coverage map                                                                                                                                                                                                                                                                                                                                                                                                                                 |

---

## Implementation & Verification Steps

- [x] **Step 1: Live Discovery on `dev` (Django Admin + Endpoint Probe)** — Confirmed `analytics_user_installs` exposes `last_version` and `date_contract_status_signed` at `/analytics/userinstall/<uuid>/change/`; the 9 new `install_session`/`session_*` models are not registered in Django Admin yet (note: `/admin/analytics/` app index returned `500`, whereas `/admin/analytics/userinstall/` returns `200`).
- [x] **Step 2: Upgrade Shared Analytics & Shifts API Infrastructure** — Updated `shared/api/schemas/analytics.schema.ts`, `shared/api/schemas/shift.schema.ts`, `shared/api/admin/analyticsApi.ts`, `shared/api/admin/shiftsApi.ts`, `shared/api/admin/ordersApi.ts`, and `shared/api/admin/djangoAdminApi.ts`.
- [x] **Step 3: Expand `session-analytics.positive.api.spec.ts` (`[API-ANALYTICS-001, 002, 004..008]`)** — All 7 tests passing on `dev`.
- [x] **Step 4: Author `session-apply-analytics.positive.api.spec.ts` (`[API-ANALYTICS-009, 010]`)** — Both tests passing on `dev` with zero cleanup warnings.
- [x] **Step 5: Expand `session-analytics.negative.api.spec.ts` (`[API-ANALYTICS-003, 012..014]`)** — All 4 tests passing on `dev`.
- [ ] **Step 6: Verify Server-Side DB-Only State (SQL / Fixtures)** — `last_version` verified via Django Admin; remaining DB-only checks (`date_contract_status_signed` backfill `0006`, `install_session` bits `1/2/4` & AppsFlyer UTM fallback, `session_jdp` Jooble bit `2`, `company_flagged` `[applied, refused_auto]`, `session_apply_status` append-only rows) require read-only Postgres access or dedicated `dev` fixtures.
- [x] **Step 7: Sync Registry, Wiki, Static Gates & QA Review** — `README.md`, `registry:sync`, `wiki:sync`, `verify`, `test:infra`, and live `dev` run (`13/13 passed`).

## Findings & Discovered Weak Spots (Live DEV — 2026-12-01)

1. **Django Admin `/admin/analytics/` app index returns `500` on `dev`** (discovered during Step 1 discovery), while individual model views like `/admin/analytics/userinstall/` return `200` and expose `last_version` + `date_contract_status_signed`. The 9 new `install_session`/`session_*` tables are not registered in Django Admin.
2. **DRF `SimpleRateThrottle` concurrency behavior (`30 req/min`):** Under concurrent bursts (4 parallel requests), non-atomic cache increment can allow slightly >30 requests before tripping `429`; sequential/2-wide bursts trip `429` cleanly without affecting other `X-Install-ID`s (`[API-ANALYTICS-014]`).
3. **Order deactivation canonical status:** `POST /v1/orders/external/<id>/change-status/` with `{ status: "deactivated", confirm: true }` transitions the order to `cancelled` and transitions the contractor's shift out of `applied`/`security_check` (`[API-ANALYTICS-010]`).

---

## Gaps, Spec Conflicts & Open Questions

1. **DB Readback Mechanism on `dev`:** To assert server-side computed fields (`analytics_user_installs.last_version`, `date_contract_status_signed`, `install_session` bits `1/2/4` & UTM fallback, `session_jdp` Jooble bit `2`, `session_apply` & `session_apply_status` history), we need either Django Admin visibility (`/admin/analytics/`) OR read-only Postgres access on `dev`. Verify in Step 1.
2. **Company Red-Flag (`company_flagged`) Test Fixture:** Confirm whether a dedicated red-flagged contractor/company pair exists on `dev` or if CRM API supports setting/unsetting a company red flag on `DS_CONTRACTOR_2_PHONE` for `[API-ANALYTICS-011]` / manual QA.
3. **Jooble Vacancy Fixture:** Confirm whether `dev` has an order with a populated Jooble vacancy ID so we can verify BE-computed `session_jdp.flags & 2`.
4. **Late `end_date` Bits `8/16` Behavior (Named in `mr656-agent-handoff.md`):** Journal `#124720` says late `end_date` does not recalculate flags; current code freezes bits `1/2/4` and copies `8/16` from the late payload. Confirm with Dev/BA if that remains final.
5. **Accepted Residual (`company_flagged` `FLAG_SUCCESS=2`):** Per `mr656-agent-handoff.md`, `session_apply` still stores `flags=2` for red-flagged applies (mobile relies on omission from `applies`). Do not file as a blocker in this pass.
6. **Paired Mobile Blockers (`#23500` Reopened):** `BUG-1` (`install_session` not emitted by iOS `1.7.8 (376)`) and `BUG-2` (`session_search` `type="map"` not emitted on SERP → Map) remain open on Mobile; BE `#23465` can be verified independently via API + DB/Admin.
