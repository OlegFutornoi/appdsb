# Shift Lifecycle — Auto-Cleanup, Concise Logging, Notifications Baseline & Negative Flows

> **Source of Truth:** Persistent context & progress tracker. Mark each step `[x]` immediately after verification; log all bugs/anomalies in Section 5.

- **Status:** `DONE — All Phases 1–5 Completed & Verified on dev`
- **Created:** `2026-11-28` | **Env:** `dev`
- **Goal:**
    1. Configurable `--cleanup` CLI flag (`CLEANUP_AFTER_TEST`, default `false` to inspect HR shift; `--cleanup` deletes both contractor and order). Cleared stale `logs/created-test-orders.json`.
    2. Concise, factual, numbered step-by-step logging (`E2eTelemetry.logStep()`).
    3. Reference baseline of HR, CRM, and Contractor notifications/pushes (`docs/shift-lifecycle-notifications-baseline.md`).
    4. Backend negative & FSM/RBAC boundary tests (`tests/api/shift-lifecycle/shift-lifecycle.negative.api.spec.ts`).

---

## 1. Decisions Log

| Topic                          | Decision                                                                                                                                                                                                          |
| :----------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`--cleanup` CLI flag**       | Default (`CLEANUP=false`): keeps contractor + order so HR Cabinet shows `1 / 0 / 0` with expandable confirmed shift. With `--cleanup`: deletes both contractor (`204`) and order (`deleted`), verified in Step 8. |
| **Structured Concise Logging** | Every test prints crisp numbered steps (`[TEST-ID][+Xs][N] ...`) via `E2eTelemetry.logStep()` with zero fluff.                                                                                                    |
| **Notifications Baseline**     | Captured live via `GET /v1/ws/notifications/` and documented in `docs/shift-lifecycle-notifications-baseline.md`; asserted automatically in `[API-SHIFT-001]` & `[E2E-SHIFT-001]`.                                |

---

## 2. Execution Checklist

### Phase 1: Auto-Cleanup + Clear Tracker + `NotificationsApi` + Concise Logger

- [x] **1.1** Clear `logs/created-test-orders.json` (`[]`).
- [x] **1.2** Create `shared/api/schemas/notification.schema.ts` and `shared/api/admin/notificationsApi.ts`.
- [x] **1.3** Add concise factual step-by-step logging (`logStep`) to `shared/helpers/e2eTelemetry.ts`.
- [x] **1.4** Add `cleanupOrderAsCrm()` (`deleted` with `archived` fallback) + `--cleanup` CLI flag in `scripts/run-tests.mjs` & `config/shiftTestConfig.ts`.

### Phase 2: Wire Auto-Cleanup, Notifications & Concise Logging into Main Tests

- [x] **2.1** Update `tests/api/shift-lifecycle/full-shift-flow.positive.api.spec.ts` (`[API-SHIFT-001]`).
- [x] **2.2** Update `tests/e2e/shift-lifecycle/full-shift-flow.positive.e2e.spec.ts` (`[E2E-SHIFT-001]`).
- [x] **2.3** Run `[API-SHIFT-001]` live on `dev` with `--cleanup` — PASSED (`1.1m`).

### Phase 3: Reference Document (`docs/shift-lifecycle-notifications-baseline.md`)

- [x] **3.1** Generate `docs/shift-lifecycle-notifications-baseline.md` with exact live payloads, `notification_type` codes, Ukrainian copy, and anomalies.

### Phase 4: Backend Negative & FSM Boundary Suite (`[API-SHIFT-002]`)

- [x] **4.1** Implement `tests/api/shift-lifecycle/shift-lifecycle.negative.api.spec.ts` (`[API-SHIFT-002]`).
- [x] **4.2** Run `[API-SHIFT-002]` live on `dev` — PASSED (`32.0s`), all 7 negative/FSM/RBAC guards returned proper `400`/`403` and cleaned up contractor + order.

### Phase 5: Verify, Sync & Close

- [x] **5.1** Run `npm run registry:check && npm run imports:check && npm run lint && npm run typecheck`.
- [x] **5.2** Move plan to `plans/done/`.

---

## 5. Findings & Discovered Weak Spots

- **[Notifications Baseline]** Verified HR WS bell sequence: `contractor_shift_applied` (on apply) → `contractor_briefing_needed` (on assign, first shift) → `shift_needs_rating` + `shift_needs_approval` (on stop/report).
- **[Copy Bug]** `contractor_shift_applied.data.contractor_name` contains a double space (`"Марія  БондаренкоQA"`) when `middle_name` is empty, while the other 3 notification types normalize it to a single space.
- **[Order Deletion]** `POST /v1/orders/external/{id}/change-status/` with `{ status: "deleted", confirm: true }` cleanly deletes the order via CRM Agent API (`200 OK`).
- **[Negative/FSM/RBAC Audit]** All 7 backend guardrails in `[API-SHIFT-002]` passed cleanly: unmoderated apply (`400`), duplicate apply (`400`), start before assign (`400`), HR agree before report (`400`), report before stop (`400`), contractor calling HR agree (`403`), contractor calling CRM moderation (`403`).
