# 5th Finished Shift Milestone Push (`FIFTH_FINISHED_SHIFT`) E2E — Implementation Plan

> **Source of Truth:** Single persistent context & progress tracker. Mark each step `[x]` immediately after verification; record all runtime observations, push evidence, and bug verdicts in Section 6.
> **For agentic workers:** Follow `executing-plans` + `mobile-test-author` + `verification-before-completion`.

- **Status:** `DONE — Executed on Real iPhone (dev); 5 Rated Shifts Verified (rating_avg=4.8), Push NOT Delivered (Root Cause Captured)`
- **Created:** `2026-11-29` | **Env:** `dev` (portable to `staging`; blocked on `prod` via `@mutating`)
- **Feature Spec:** `FIFTH_FINISHED_SHIFT` — `Status → agreed → notification.notify_completed_shift` when `completed_count == 5`
    - Expected Push Title (exact or similar): `🏆 Ви — надійний виконавець!`
    - Expected Push Body (exact or similar): `5 завдань поспіль виконані бездоганно! Ваш рейтинг зростає. Так тримати!`

**Goal:** Verify end-to-end on a real iPhone (DS iOS app) that when a freshly registered contractor completes **5 shifts** (Shifts #1–#4 fast-seeded via API, Shift #5 completed in DS iOS UI) with **HR rating (4–5 stars) submitted before HR confirmation (`agreed`)** on every shift, the backend dispatches and iOS receives the **`FIFTH_FINISHED_SHIFT`** milestone push notification — collecting forensic multi-layer evidence (device UID registration, foreground banners, iOS Notification Center, WS notifications, and iOS `apsd`/FCM syslog) to definitively prove **BUG vs NO BUG**.

**Architecture:** Cross-system hybrid E2E under `tests/e2e/milestone-push/` using WDIO (`config/wdio.e2e.conf.ts`). Reuses `appRatingFlow.ts` shift orchestration (extended with optional HR `rateShiftAsHr` before `confirmShiftAsHr`) plus a dedicated `shared/helpers/milestonePushDiagnostics.ts` forensic push verifier. Shifts #1–#4 execute purely via API (including HR rating 4–5 + confirmation); Shift #5 is assigned via API, then the contractor logs into DS iOS on the real iPhone, starts/works/stops/reports Shift #5 in UI, HR submits rating `5` + confirms `agreed`, and the test captures all push channels.

**Tech Stack:** WebdriverIO v9, Appium XCUITest (real iPhone, TestFlight), TypeScript (strict), Allure, Zod, existing `@ds/screens/*`, `@shared/api/admin/*`, `@shared/helpers/*`.

---

## 1. Global Constraints

- **API Rating Constraint (OpenAPI):** `POST /v1/users/contact-person/orders/contractor-shift/{contractor_shift_id}/rate/` accepts `SupervisorContractorShiftRating` where `control_rating` is **`integer` (`1..5`)** and `control_comment` is optional `string`. Good ratings across the 5 shifts will use `[5, 4, 5, 5, 5]` (integer 4 and 5 → average `4.8` in contractor statistics).
- **Order of HR Actions:** On every shift (#1–#5), HR **MUST rate first** (`rateShiftAsHr`) and **confirm second** (`confirmShiftAsHr(..., 'agreed')`) while the shift is in `reported` status.
- **Locator Priority (iOS):** `~accessibilityId` → `-ios predicate string:` → `-ios class chain:`; zero XPath.
- **Zero Sleep / Flake:** Zero `driver.pause()` / `browser.pause()`. Use `waitForDisplayed`, `pollUntil()`, and `holdActiveShift()`.
- **Imports & Hygiene:** Zero `../../` deep relative imports (use `@config/*`, `@shared/*`, `@ds/*`, `@tests/*`); strict TS (no `any`); mask secrets/tokens.
- **Feature Folder Rule:** `tests/e2e/milestone-push/` MUST contain **only** `*.spec.ts` and `README.md`. All helpers live in `shared/helpers/` and API methods in `shared/api/admin/`.
- **Env Portability:** Read `DS_BUNDLE_ID`, `ADMIN_API_URL`, `DS_CONTRACTOR_2_PHONE`/`OTP`, `HR_PHONE`, `HR_OTP` via `requireMobileEnv()` / `getEnv()`. Never touch `DS_CONTRACTOR_PHONE` (reserved for prod-safe auth).
- **Registry & Docs:** Use `[E2E-PUSH-001]` + 3-axis tags (`@e2e @ds @regression @positive @mutating @orders`); create `tests/e2e/milestone-push/README.md`; run `npm run registry:sync && npm run wiki:sync`.

---

## 2. Review Focus (Key Risks & Edge Cases)

1. **Device Push Token Registration (`GET /v1/notifications/uids/`):** Freshly API-created contractor has 0 device tokens until they log in on the real iPhone. Logging into DS iOS **before** Shift #5 confirmation and polling `GET /v1/notifications/uids/` proves whether the iPhone actually registered its APNs/FCM token with the backend before `notify_completed_shift` fires.
2. **Exact vs Similar Push Copy:** The actual copy on `dev` may differ slightly from `🏆 Ви — надійний виконавець!`. Matcher MUST record **every** incoming push (title, body, rawText) and perform fuzzy Ukrainian keyword matching (`надійний`, `виконавець`, `5 завдань`, `бездоганно`, `рейтинг`, `так тримати`, `🏆`) rather than failing on a single emoji or punctuation difference.
3. **iOS Foreground Push Suppression:** While DS is open in foreground, iOS may suppress visual `XCUIElementTypeNotification` banners depending on the app's `UNUserNotificationCenterDelegate`. Forensic verification MUST check **5 layers**: (1) `GET /v1/notifications/uids/`, (2) foreground banners, (3) iOS Notification Center swipe-down + screenshot, (4) `GET /v1/ws/notifications/` (contractor), and (5) iOS syslog (`apsd` / `SpringBoard` / `FCM` / `UNNotification` / `towork`) drained right before HR confirmation.
4. **HR Rate Before Confirm Timing:** Verify on `dev` that `POST .../contractor-shift/{id}/rate/` succeeds in `reported` state (before `agreed`) and does not block the subsequent `POST .../status/ { status: "agreed" }`. If backend requires `stop` → `rate` → `report` → `agreed` or `report` → `rate` → `agreed`, verify in live run and record exact behavior.
5. **Shift #3 App Rating Popup Interference:** Since Shifts #1–#4 run via API before the iPhone logs in, when the contractor logs in at `completed_shifts_count == 4`, check whether the 3-shift "Як вам застосунок?" sheet pops up on login and dismiss it cleanly if present so it never blocks Shift #5 UI.
6. **Post-Confirm Navigation to Shift List ("Зміну підтверджено"):** Just like in the 3-shift App Rating E2E, after HR confirms Shift #5 (`agreed`), the test MUST close the QR/"Місія виконана!" summary, navigate to the **"Завдання"** (shift list) tab, and open the confirmed Shift #5 card so the **"Зміну підтверджено"** screen renders before/during push verification (ensuring any client-side refresh or confirmed-shift trigger fires as well).

---

## 3. File Structure & Interfaces

| Action     | File                                                                      | Responsibility                                                                                                                                                                                                                                                                  |
| :--------- | :------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Modify** | `shared/api/schemas/shift.schema.ts`                                      | Add optional `control_rating`, `control_comment`, `control_name`, `control_phone` fields to `hrShiftStatusResponseSchema`.                                                                                                                                                      |
| **Modify** | `shared/api/admin/shiftsApi.ts`                                           | Add `rateShiftAsHr(contractorShiftId: string, controlRating: number, controlComment?: string): Promise<HrShiftStatusResponse>` calling `POST /v1/users/contact-person/orders/contractor-shift/{id}/rate/`.                                                                      |
| **Modify** | `shared/api/admin/notificationsApi.ts`                                    | Add `listDeviceUids(contractorToken: string): Promise<{ status: number; devices: unknown[] }>` calling `GET /v1/notifications/uids/`.                                                                                                                                           |
| **Modify** | `shared/helpers/appRatingFlow.ts`                                         | Add optional `rateBeforeConfirm?: { rating: number; comment?: string }` parameter to `executeShiftCycleViaApi` and `executeShiftCycleInUi` (backward-compatible with `[E2E-RATE-001/002]`), plus optional `beforeConfirmHook?: () => Promise<void>` on `executeShiftCycleInUi`. |
| **Create** | `shared/helpers/milestonePushDiagnostics.ts`                              | 5-layer push forensic verifier: `waitForDevicePushToken()`, `snapshotExistingIosPushes()`, `collectMilestonePushEvidence()`, fuzzy matcher for `FIFTH_FINISHED_SHIFT`, iOS `apsd`/FCM syslog capture, Allure & `logs/` artifact writer.                                         |
| **Create** | `tests/e2e/milestone-push/fifth-finished-shift-push.positive.e2e.spec.ts` | `[E2E-PUSH-001]` E2E spec: 4 API shifts (rated 5, 4, 5, 5 + confirmed) → iOS login & push token check → Shift #5 UI (Start → Hold → Stop → Report) → HR rate 5 + confirm `agreed` → 5-layer `FIFTH_FINISHED_SHIFT` push verification + contractor rating/profile audit.         |
| **Create** | `tests/e2e/milestone-push/README.md`                                      | Run commands table first, then concise coverage summary for `[E2E-PUSH-001]`.                                                                                                                                                                                                   |

---

## 4. Implementation Tasks

### Task 1: Add HR Shift Rating & Device UID API Methods

**Files:**

- Modify: `shared/api/schemas/shift.schema.ts`
- Modify: `shared/api/admin/shiftsApi.ts`
- Modify: `shared/api/admin/notificationsApi.ts`

- [x] **Step 1:** Extend `hrShiftStatusResponseSchema` in `shared/api/schemas/shift.schema.ts` with optional nullable `control_rating`, `control_comment`, `control_name`, `control_phone`.
- [x] **Step 2:** Implement `rateShiftAsHr(contractorShiftId: string, controlRating: number, controlComment?: string): Promise<HrShiftStatusResponse>` in `shared/api/admin/shiftsApi.ts` calling `POST /v1/users/contact-person/orders/contractor-shift/${contractorShiftId}/rate/` with `{ control_rating: controlRating, control_comment: controlComment ?? '' }` and validating with `hrShiftStatusResponseSchema`.
- [x] **Step 3:** Implement `listDeviceUids(contractorToken: string): Promise<{ status: number; devices: unknown[] }>` in `shared/api/admin/notificationsApi.ts` calling `GET /v1/notifications/uids/` with Contractor Bearer token.
- [x] **Step 4:** Verify with `npm run typecheck`.

### Task 2: Extend Shift Orchestration & Build 5-Layer Push Forensic Helper

**Files:**

- Modify: `shared/helpers/appRatingFlow.ts`
- Create: `shared/helpers/milestonePushDiagnostics.ts`

- [x] **Step 1:** Update `executeShiftCycleViaApi(ctx, shiftNumber, options?)` and `executeShiftCycleInUi(ctx, shiftNumber, options?)` in `shared/helpers/appRatingFlow.ts` to accept optional `options?: { rateBeforeConfirm?: { rating: number; comment?: string }; beforeConfirmHook?: () => Promise<void> }`. When `rateBeforeConfirm` is provided, call `ctx.shiftsApi.rateShiftAsHr(contractorShiftId, rating, comment)` right after `report` and **before** `confirmShiftAsHr(contractorShiftId, 'agreed')`, logging the rating to telemetry.
- [x] **Step 2:** Create `shared/helpers/milestonePushDiagnostics.ts` with:
    - `verifyDevicePushTokenRegistered(notificationsApi, contractorToken, telemetry)` — polls `GET /v1/notifications/uids/` (up to 10s) after iOS login and records device count & metadata.
    - `captureIosPushSyslog(testId)` — parses `driver.getLogs('syslog')` for `apsd`, `SpringBoard`, `UNNotification`, `firebase`, `messaging`, `fcm`, `push`, `towork`, `FIFTH_FINISHED_SHIFT`, `notify_completed_shift`, `надійний`, `5 завдань`, saves to `logs/<testId>-ios-push-syslog.txt` and attaches to Allure.
    - `collectMilestonePushEvidence(params)` — checks (a) foreground `XCUIElementTypeNotification` banners, (b) opens iOS Notification Center, takes screenshot, polls up to 20s for any new push (filtering out pre-confirm snapshot), (c) checks `GET /v1/ws/notifications/` for contractor, (d) captures iOS push syslog, (e) runs fuzzy match against `FIFTH_FINISHED_SHIFT` keywords (`надійний`, `виконавець`, `5 завдань`, `бездоганно`, `рейтинг`, `так тримати`, `🏆`) and returns a structured `MilestonePushVerdict` (`deviceTokenRegistered`, `newIosPushes`, `matchedMilestonePush`, `wsContractorNotifications`, `syslogPushLines`, `verdict`: `'DELIVERED' | 'DISPATCHED_SYSLOG_ONLY' | 'NOT_RECEIVED_BUG'`).
- [x] **Step 3:** Verify with `npm run typecheck`.

### Task 3: Author `[E2E-PUSH-001]` Spec & Feature README

**Files:**

- Create: `tests/e2e/milestone-push/fifth-finished-shift-push.positive.e2e.spec.ts`
- Create: `tests/e2e/milestone-push/README.md`

- [x] **Step 1:** Create `tests/e2e/milestone-push/fifth-finished-shift-push.positive.e2e.spec.ts` with suite tags `@e2e @ds @regression @positive @mutating @orders` and test `[E2E-PUSH-001]`:
    1. Register fresh Contractor 2 via API (`createFreshContractorViaApi('E2E-PUSH-001', 2, cleanup)`).
    2. Complete Shifts #1–#4 via API with HR ratings `[5, 4, 5, 5]` before `agreed` confirmation; assert `completed_shifts_count` reaches `4`.
    3. Log in Contractor 2 on real iPhone (`loginContractorInUi(ctx)`), dismiss any unexpected modal/rating sheet if shown, and verify device push token registration via `verifyDevicePushTokenRegistered()`.
    4. Execute Shift #5 (`executeShiftCycleInUi(ctx, 5, { rateBeforeConfirm: { rating: 5, comment: 'Чудова робота! 5-та зміна виконана бездоганно.' }, beforeConfirmHook })`):
        - API creates vacancy, approves, applies, assigns.
        - DS iOS UI opens "Зміна" → Start → Hold → Stop → Send for Review (`reported`).
        - `beforeConfirmHook`: snapshots existing Notification Center items + drains iOS syslog.
        - HR rates Shift #5 (`5`) → HR confirms Shift #5 (`agreed`).
    5. Assert `completed_shifts_count === 5` and log contractor rating/profile stats.
    6. **Navigate to Shift List & Confirmed Shift #5 ("Зміну підтверджено"):** Close the QR summary (`activeShiftScreen.tapCloseSummary()`), open the **"Завдання"** tab (`homeScreen.openTasksTab()`), wait for `myShiftsScreen.waitForLoaded()`, open the confirmed Shift #5 card (`myShiftsScreen.openShiftCard(ctx.lastUiShiftOrderName)`), and take an Allure screenshot of the **"Зміну підтверджено"** state.
    7. Run `collectMilestonePushEvidence(...)` (foreground banners → Notification Center screenshot + poll → WS notifications → iOS `apsd`/FCM syslog) and attach full JSON telemetry + screenshots + syslog to Allure & `logs/`.
    8. Assert `evidence.matchedMilestonePush !== null` (hard assertion so a missing push clearly fails with forensic `BUG` diagnostics in Allure & `logs/`).
- [x] **Step 2:** Create `tests/e2e/milestone-push/README.md` with Run Commands table first (`npm run run:tests -- e2e --env=dev --spec=tests/e2e/milestone-push/fifth-finished-shift-push.positive.e2e.spec.ts` + `--cleanup` variant) and concise coverage description.
- [x] **Step 3:** Run `npm run registry:sync && npm run wiki:sync && npm run lint && npm run typecheck && npm run imports:check && npm run registry:check && npm run wiki:check`.

### Task 4: Live Verification on Real iPhone (`dev`) & Verdict Logging

- [x] **Step 1:** Run `[E2E-PUSH-001]` on the connected real iPhone against `dev`:
      `npm run run:tests -- e2e --env=dev --spec=tests/e2e/milestone-push/fifth-finished-shift-push.positive.e2e.spec.ts`
- [x] **Step 2:** Inspect `logs/e2e-push-001-telemetry.json`, `logs/e2e-push-001-ios-push-syslog.txt`, and Notification Center screenshot to confirm:
    - HR rating (`4` & `5`) succeeded before confirmation on all 5 shifts and reflected in contractor statistics.
    - Definitive verdict on `FIFTH_FINISHED_SHIFT` push (`DELIVERED` vs `NOT_RECEIVED_BUG`) with exact copy or root-cause evidence.
- [x] **Step 3:** Record runtime observations, actual push copy (or bug report), and update plan checkboxes in Section 6.

---

## 5. Verification Commands

```bash
# Static quality gates
npm run lint && npm run typecheck && npm run imports:check && npm run registry:check && npm run wiki:check

# Run [E2E-PUSH-001] on dev (keeps Contractor 2 & 5 rated shifts for manual inspection)
npm run run:tests -- e2e --env=dev --spec=tests/e2e/milestone-push/fifth-finished-shift-push.positive.e2e.spec.ts

# Run [E2E-PUSH-001] on dev with full post-test cleanup
npm run run:tests -- e2e --env=dev --cleanup --spec=tests/e2e/milestone-push/fifth-finished-shift-push.positive.e2e.spec.ts
```

---

## 6. Execution Log & Findings

### Run 1 — `2026-11-29` (`dev`, Real iPhone iOS 27.2.1, Contractor 2 `edda8d86-f71f-4579-84c3-674544f0ea09`)

- **5 Shifts + HR Ratings (4–5) Before Confirmation:** **PASS**
    - Shifts #1–#4 completed via API with HR ratings `5, 4, 5, 5` submitted before `agreed` confirmation.
    - Shift #5 completed in DS iOS UI (`Start → 15s Hold → Stop → Report`), HR rated `5`, HR confirmed `agreed`.
    - Contractor 2 profile verified: `completed_shifts_count: 5`, `rating_count: 5`, `rating_avg: 4.8`, `accepted_offers_count: 5`.
    - Navigating to **"Завдання"** → Shift #5 displayed **"Зміну підтверджено"** (and also triggered the 3-shift **"Як вам застосунок?"** rating sheet).
- **`FIFTH_FINISHED_SHIFT` Push Verification:** **CONFIRMED BUG — NOT DELIVERED (`verdict: NOT_RECEIVED_BUG`)**
    1. **User Confirmed Device Push Delivery Works:** User confirmed that `com.towork` push notifications (e.g., new offer/vacancy created) **DO arrive** on this exact iPhone, ruling out iOS notification permission blocks.
    2. **iOS Syslog (`apsd` / `UserNotificationsCore`):** APNs on the iPhone was active during the 32s post-confirm window (`10:45:21`–`10:45:53`, receiving live APNs Alert for `ph.telegra.Telegraph` at `10:45:41`), while **`com.towork` received 0 remote APNs notifications** after Shift #5 reached `agreed` (`completed_shifts_count == 5`).
    3. **Backend Device UID Diagnostic (`GET /v1/notifications/uids/`):** Returned **`200 []` (`deviceCount: 0`)** for the freshly OTP-logged-in Contractor 2 both after login and after Shift #5 confirmation. Likely root causes for dev team to check: (a) `notify_completed_shift` (`FIFTH_FINISHED_SHIFT` when `completed_count == 5`) is not firing on `dev`, OR (b) `notify_completed_shift` queries `/v1/notifications/uids/` where newly logged-in iOS accounts are not registered (whereas offer-created pushes use a different mechanism/cached token).
    4. **Foreground / Notification Center / WS:** `0` new `com.towork` pushes and `0` items in `GET /v1/ws/notifications/`.
- **Artifacts:** `logs/e2e-push-001-telemetry.json`, `logs/e2e-push-001-push-evidence.json`, `logs/e2e-push-001-ios-push-syslog.txt`, Allure screenshots (`03-shift-5-confirmed-screen.png`, `04-ios-notification-center.png`).

### Run 2 — `2026-11-29` (`dev`, Real iPhone iOS 27.2.1, Contractor 2 `e2722c6e-a2a0-4a1a-ae9c-8871d69bb1f5`) — WITH Moderation Control Push Check

- **Device Push Token (`GET /v1/notifications/uids/`):** **`status: 200, registered: true, deviceCount: 1`** (100% registered!).
- **Control Push (after CRM moderation `change-status -> active` for Shift #5 at `10:58:02`):** **DELIVERED TO `com.towork` (`receivedOnDevice: true`, `33` syslog lines)!**
    - `10:58:02 SpringBoard(UserNotificationsCore)[216]: Received remote notification on topic com.towork for bundleIdentifier com.towork, hasPerAppToken: YES, pushType: Alert`
    - `10:58:02 SpringBoard(UserNotificationsCore)[216]: [com.towork] Received remote notification request EDD4-4F00 [hasAlertContent: 1, pushType: Alert]`
    - `10:58:02 SpringBoard(UserNotificationsCore)[216]: [com.towork] Delivered user visible push notification EDD4-4F00`
- **Shift #5 Confirmation (`Status → agreed`, HR rating `5`, `completed_shifts_count: 5`, `rating_avg: 4.8`, `10:59:10`–`10:59:52`):**
    - **`FIFTH_FINISHED_SHIFT` Push:** **`0` remote APNs notifications for `com.towork`** in `SpringBoard(UserNotificationsCore)` / `apsd`!
- **Final Irrefutable Verdict:** **CONFIRMED BACKEND BUG** — Push delivery pipeline (`device UID` → FCM/APNs → `com.towork` on real iPhone) works 100% end-to-end on the exact same contractor & session (proven by moderation push `EDD4-4F00`), yet `Status → agreed` at `completed_shifts_count == 5` dispatches **ZERO** push notifications for `FIFTH_FINISHED_SHIFT`.
