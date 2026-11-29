# Shift End Reminder Push (`REMINDER_END`, -5m before `date_end`) E2E — Implementation Plan

> **Source of Truth:** Single persistent context & progress tracker. Mark each step `[x]` immediately after verification; record runtime observations in Section 5.
> **For agentic workers:** Follow `executing-plans` + `mobile-test-author` + `verification-before-completion`.

- **Status:** `DONE — Passed Live on Real iPhone (dev)`
- **Created:** `2026-11-29` | **Env:** `dev` (portable to `staging`; blocked on `prod` via `@mutating`)
- **Feature Spec:** `REMINDER_END` — Celery Beat `notification.send_shift_notifications` (`*/5`); `offset -5m` from `date_end`; `WORKING_STATES` (`working` / `paused`)
    - Expected Push Title: `Завершення зміни 🙌🏻`
    - Expected Push Body: `Натисніть «Завершити зміну», щоб усе зарахувалося.`

**Goal:** Verify end-to-end on a real iPhone (DS iOS) that a contractor in `working` state receives the **`REMINDER_END`** push notification 5 minutes before `date_end`, completing in ~2–5 minutes by creating a Beat-aligned short shift (`date_end = nextBeatTick + 5m`) via official API.

**Architecture:** Extends `OrdersApi` with optional `explicitSchedule` (and `updateShiftTimesAsCrm`), adds reusable `computeNextBeatAlignedSchedule()` + `waitForAppPush()` to `milestonePushDiagnostics.ts`, and adds `[E2E-PUSH-003]` under `tests/e2e/milestone-push/shift-reminder-end-push.positive.e2e.spec.ts`.

---

## 1. Tasks

- [x] **Task 1:** Extend `OrdersApi` (`shared/api/admin/ordersApi.ts`) with optional `explicitSchedule` on `createVacancyAsHr()` and `updateShiftTimesAsCrm()`.
- [x] **Task 2:** Add `computeNextBeatAlignedSchedule()` and generic `waitForAppPush()` (SpringBoard Notification Center + iOS `apsd` syslog + screenshot) to `shared/helpers/milestonePushDiagnostics.ts`.
- [x] **Task 3:** Create `tests/e2e/milestone-push/shift-reminder-end-push.positive.e2e.spec.ts` (`[E2E-PUSH-003]`), update `tests/e2e/milestone-push/README.md`, and run `npm run registry:sync && npm run wiki:sync`.
- [x] **Task 4:** Run static gates (`lint`, `typecheck`, `imports:check`, `registry:check`, `wiki:check`) and execute `[E2E-PUSH-003]` live on real iPhone (`dev`).

---

## 2. Verification Commands

```bash
npm run registry:sync && npm run wiki:sync && npm run lint && npm run typecheck && npm run imports:check && npm run registry:check && npm run wiki:check
npm run run:tests -- e2e --env=dev --spec=tests/e2e/milestone-push/shift-reminder-end-push.positive.e2e.spec.ts
```

---

## 3. Execution Log & Findings

### Run 1 — `2026-11-29` (`dev`, Real iPhone iOS 27.2.1, Contractor 2 `6c992e77-6f8b-4e13-86b5-bb38614a2155`) — **PASSED (`1 passing`, `5m 19.3s`)**

- **Beat-Aligned Short Shift:** `2026-11-29 11:21–11:30` (Kyiv), aligned to `nextBeatTick = 2026-11-29T09:25:00.000Z` (`11:25:00` Kyiv).
- **Shift Started via API (`working`):** `csId=07f21b61-e12f-420f-b79e-19d7eae67e4b`.
- **`REMINDER_END` Push Delivered Live on Beat Tick (`11:25:00`):**
    - **SpringBoard Notification Center text:** `"ДОСПРАВИ DEV, зараз, Завершення зміни 🙌🏻, Натисніть «Завершити зміну», щоб усе зарахувалося."`
    - **iOS Syslog (`apsd` / `UserNotificationsCore`):** `34` `com.towork` remote notification lines.
    - **Post-push shift completion:** Closed shift cleanly in DS iOS UI, HR rated `5`, HR confirmed `agreed`.
    - **Artifacts:** `logs/e2e-push-003-reminder_end-push.json`, `logs/e2e-push-003-telemetry.json`, Allure screenshot `01-reminder-end-push.png`.
