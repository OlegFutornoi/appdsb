# App Rating Popup After 3 Confirmed Shifts (E2E) — Implementation Plan

> **Source of Truth:** Single persistent context & progress tracker. Mark each step `[x]` immediately after verification; record all runtime observations and bugs in Section 6.
> **For agentic workers:** Follow `executing-plans` + `mobile-test-author` + `verification-before-completion`.

- **Status:** `DONE — Tests Implemented, Executed on Real iPhone (dev), Bug Reported`
- **Created:** `2026-11-28` | **Env:** `dev` (portable to `staging`; blocked on `prod` via `@mutating`)
- **Spec / Design:** [Figma — ДоСправи `⭐️ Rate` (node `24855:292203`)](https://www.figma.com/design/bXhjQrkXHgKolcgb1YJEP7/%D0%94%D0%BE%D0%A1%D0%BF%D1%80%D0%B0%D0%B2%D0%B8-Project-UI-Design-file?node-id=24855-292203&t=OY4vJGrj56mQPE89-0)

**Goal:** Verify end-to-end on a real iPhone (DS iOS app) that after a freshly registered contractor completes and receives HR confirmation for **3 consecutive shifts**, the **"Як вам застосунок?"** bottom sheet appears and correctly routes both branches: **Like → App Store / In-App Review** (`[E2E-RATE-001]`) and **Dislike → Internal Feedback Form → Thank You** (`[E2E-RATE-002]`).

**Architecture:** Fast cross-system hybrid E2E under `tests/e2e/app-rating/` using WDIO (`config/wdio.e2e.conf.ts`). Per user optimization: **Registration + Shifts #1 & #2 + Shift #3 apply/assign execute purely via API**, while **Shift #3 execution (Start → Work → Stop → Report) + HR confirmation + the App Rating popup flow execute directly in the DS iOS app UI** on a real iPhone with Allure screenshots of every popup screen. Contractor 2 (`DS_CONTRACTOR_2_PHONE`) runs the positive branch (`[E2E-RATE-001]`) and Contractor 3 (`DS_CONTRACTOR_3_PHONE`) runs the negative branch (`[E2E-RATE-002]`) so data is preserved for both accounts.

**Tech Stack:** WebdriverIO v9, Appium XCUITest (real iPhone, TestFlight), TypeScript (strict), Allure, Zod, existing `@ds/screens/*` & `@shared/api/admin/*`.

---

## 1. Global Constraints

- **Contractor UI-Only Mandate:** Registration, shift apply, shift start/stop/report, confirmed-shift summary inspection, and rating popup flows MUST run in DS iOS UI (never bypassed via Contractor API).
- **Locator Priority (iOS):** `~accessibilityId` → `-ios predicate string:` → `-ios class chain:`; zero XPath unless impossible otherwise.
- **Zero Sleep / Flake:** Zero `driver.pause()` / `browser.pause()`. Use `waitForDisplayed`, `pollUntil()`, and `holdActiveShift()`.
- **Imports & Hygiene:** Zero `../../` deep relative imports (use `@config/*`, `@shared/*`, `@ds/*`, `@tests/*`); strict TS (no `any`); mask secrets.
- **Env Portability:** Read `DS_BUNDLE_ID`, `ADMIN_API_URL`, `DS_CONTRACTOR_2_PHONE`/`OTP` (Case 1 — Positive), `DS_CONTRACTOR_3_PHONE`/`OTP` (Case 2 — Negative), `HR_PHONE`, `HR_OTP` via `requireMobileEnv()` / `getEnv()` so both cases retain independent test data side-by-side (`DS_CONTRACTOR_PHONE` stays untouched for prod-safe auth tests).
- **Registry & Docs:** Every `it()` uses `[E2E-RATE-NNN]` + 3-axis tags; create `tests/e2e/app-rating/README.md`; run `npm run registry:sync && npm run wiki:sync`.

---

## 2. Review Focus (Key Risks & Edge Cases)

1. **Trigger Rule (Confirmed by User):** Popup MUST appear strictly on **`≥ 3 confirmed shifts`** (NO 7-day install delay, despite the outdated Figma annotation `7 днів після встановлення`). If the app suppresses the popup due to a 7-day install gate, flag it as a **bug**.
2. **TestFlight `SKStoreReviewController` Behavior:** Apple's native In-App Review dialog (`Подобається ДоСправи?`) can be throttled or non-submittable in TestFlight builds. Case 1 MUST hard-assert the app's own **"Оцініть нас у App Store"** sheet + **"Оцінити застосунок"** tap, then check for the native iOS review alert and log a telemetry note if TestFlight suppresses it.
3. **Local Persistence Between Case 1 & Case 2 (`appium:noReset: true`):** If the app stores `hasShownAppRatingPrompt` in local `UserDefaults`/AsyncStorage (not scoped per user ID), Case 2 might not show the popup on the same device unless the flag resets on logout or fresh account. Test 2 must detect and report this as a finding if it occurs.
4. **Sequential Shift Creation (3 Shifts in One Run):** Shifts 1, 2, and 3 must be immediately startable on the same day without overlapping or blocking each other (either via adding a new shift to the same vacancy if backend allows, or creating a fresh vacancy per cycle via `ordersApi.createVacancyAsHr()`).
5. **Feedback Form Validation:** On **"Що можна покращити?"**, **"Відправити відгук"** starts disabled until at least one chip (e.g. `Зручність`) is selected; verify disabled → enabled transition before submitting.

---

## 3. Figma UI Specification (`⭐️ Rate`, `24855:292203`)

| Step / Screen                                      | Exact Ukrainian Copy (Figma)                                                           | Key UI Elements                                                                                                        |
| :------------------------------------------------- | :------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------- |
| **Trigger Screen** (`Mission complete / Accepted`) | Title: `Зміну підтверджено`<br>Desc: `Години прийняті, дякуємо за роботу!`             | Shift timeline (`Початок зміни`, `Кінець зміни`, `Тривалість зміни`), shift stars (`Як усе минуло?`), close button `X` |
| **Sheet 1: Initial Prompt** (`24855:292291`)       | Headline: `Як вам застосунок?`<br>Subtitle: `Поставте швидку оцінку`                   | Left btn: `Подобається` (👍)<br>Right btn: `Є зауваження` (👎)                                                         |
| **Sheet 2A: Like → Store** (`24855:292522`)        | Headline: `Оцініть нас у App Store`<br>Subtitle: `Це займе кілька секунд`              | 5 stars<br>Primary btn: `Оцінити застосунок`<br>Secondary btn: `Нагадати пізніше`                                      |
| **Native iOS Alert** (`24855:292659`)              | `Подобається ДоСправи?`<br>`Натисніть, щоб оцінити в App Store.`                       | 5 stars, `Не зараз` / `Надіслати` / `Скасувати`                                                                        |
| **Sheet 2B: Dislike → Feedback** (`24855:292354`)  | Headline: `Що можна покращити?`<br>Placeholder: `Розкажіть детальніше (необов’язково)` | Chips: `Пошук вакансій`, `Оплата`, `Зручність`, `Технічні проблеми`, `Інше`<br>Primary btn: `Відправити відгук`        |
| **Sheet 3B: Thank You** (`24855:292468`)           | Headline: `Дякуємо!`<br>Subtitle: `Ваш відгук допоможе нам зробити ДоСправи кращим`    | High-five illustration<br>Primary btn: `Закрити`                                                                       |

---

## 4. Test Matrix & File Structure

### Test Cases

| ID               | Spec                                                   | Tags                                               | Summary                                                                                                                                                                                                                                                                                                                      |
| :--------------- | :----------------------------------------------------- | :------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[E2E-RATE-001]` | `tests/e2e/app-rating/app-rating.positive.e2e.spec.ts` | `@e2e @ds @regression @positive @mutating @orders` | Fresh contractor registers in DS UI → completes & HR-confirms 3 shifts in DS UI (asserts NO rating popup after Shifts 1 & 2) → after Shift 3 asserts `Як вам застосунок?` appears → taps `Подобається` → asserts `Оцініть нас у App Store` → taps `Оцінити застосунок` → verifies In-App Review trigger.                     |
| `[E2E-RATE-002]` | `tests/e2e/app-rating/app-rating.negative.e2e.spec.ts` | `@e2e @ds @regression @negative @mutating @orders` | Fresh contractor registers in DS UI → completes & HR-confirms 3 shifts in DS UI (asserts NO rating popup after Shifts 1 & 2) → after Shift 3 asserts `Як вам застосунок?` appears → taps `Є зауваження` → selects chip (`Зручність`) + enters test comment → taps `Відправити відгук` → asserts `Дякуємо!` → taps `Закрити`. |

### Files to Create / Modify

- **Create:** `tests/mobile/ds/screens/AppRatingSheetScreen.ts` — Screen Object for `Зміну підтверджено`, `Як вам застосунок?`, `Оцініть нас у App Store`, `Що можна покращити?`, `Дякуємо!`, and native iOS `SKStoreReviewController` detection.
- **Create:** `tests/e2e/app-rating/appRatingFlow.helper.ts` — Reusable helper for fresh DS UI registration + 3 consecutive UI shift cycles + HR confirmation + negative popup assertions after Shifts 1 & 2.
- **Create:** `tests/e2e/app-rating/app-rating.positive.e2e.spec.ts` — `[E2E-RATE-001]` (Like → App Store / In-App Review).
- **Create:** `tests/e2e/app-rating/app-rating.negative.e2e.spec.ts` — `[E2E-RATE-002]` (Dislike → Internal Feedback Form → Thank You).
- **Create:** `tests/e2e/app-rating/README.md` — Run commands table first, then coverage summary.
- **Check/Modify (if needed):** `tests/mobile/ds/screens/RegistrationScreen.ts`, `tests/mobile/ds/screens/ActiveShiftScreen.ts`, `shared/api/admin/ordersApi.ts` (verify whether adding a new shift to the same vacancy works or if creating a new vacancy per shift is cleaner/safer).

---

## 5. Step-by-Step Flow (Per Test Case)

1. **Pre-cleanup & Fresh Registration (iOS UI):**
    - Delete test contractor by phone (`DS_CONTRACTOR_2_PHONE`) via CRM API (`contractorsApi.deleteByPhoneIfExists(phone)`).
    - Register cleanup in `CleanupRegistry`.
    - Relaunch DS app, ensure guest state, open login/registration modal, enter phone + OTP, and complete contractor registration **in DS iOS UI** (`RegistrationScreen`) with Kyiv + valid specialization.
2. **Shift 1 (UI + HR Confirm):**
    - HR API creates vacancy/shift (start `now + SHIFT_START_OFFSET_MINUTES`) → CRM API approves moderation (`active`).
    - Contractor finds vacancy in DS UI → opens details → applies (`VacancyDetailsScreen`).
    - Resolve security check if needed → HR API assigns contractor (`assigned`).
    - Contractor opens Shift tab in DS UI → taps Start → holds `SHIFT_WORK_HOLD_SECONDS` → taps Stop → taps Send for Review (`ActiveShiftScreen`).
    - HR API confirms shift (`status: "agreed"`).
    - Refresh / open confirmed shift screen in DS UI → verify `Як вам застосунок?` popup is **NOT** shown yet (confirmed shifts = 1).
3. **Shift 2 (UI + HR Confirm):**
    - Repeat Shift cycle (new shift on same vacancy or fresh vacancy) → Contractor completes in DS UI → HR API confirms (`agreed`).
    - Verify `Як вам застосунок?` popup is **NOT** shown yet (confirmed shifts = 2).
4. **Shift 3 (UI + HR Confirm + Trigger Check):**
    - Repeat Shift cycle → Contractor completes in DS UI → HR API confirms (`agreed`).
    - Open/observe confirmed shift screen (`Зміну підтверджено`) in DS UI → **assert `Як вам застосунок?` bottom sheet appears** (confirmed shifts = 3).
5. **Branch Verification:**
    - **`[E2E-RATE-001]` (Like):** Tap `Подобається` → assert `Оцініть нас у App Store` sheet visible → tap `Оцінити застосунок` → verify native iOS In-App Review alert (or record TestFlight suppression note in Allure telemetry).
    - **`[E2E-RATE-002]` (Dislike):** Tap `Є зауваження` → assert `Що можна покращити?` sheet visible → verify `Відправити відгук` disabled initially → tap chip `Зручність` → enter comment → tap `Відправити відгук` → assert `Дякуємо!` sheet visible → tap `Закрити` → assert sheet dismissed.
6. **Teardown:**
    - Always delete temporary contractor via `CleanupRegistry` so Case 2 starts with a completely clean user; handle orders per `shiftCfg.cleanupAfterTest` (`--cleanup`).

---

## 6. Execution Checklist

### Phase 0: Pre-Flight & UI Discovery

- [x] **0.1** Locked fast hybrid flow: fresh vacancy per shift with distinct categories + unique hourly rates; Registration + Shifts #1 & #2 + Shift #3 apply/assign via API, Shift #3 work/report + popup verification in DS iOS UI.
- [x] **0.2** Verified live iOS behavior + captured screenshot (`Відгук замовника` QR screen) and 8,114 iOS `syslog` lines after Shift #3 HR confirmation.
- [x] **0.3** Verified on `dev` that the popup does NOT trigger after `≥ 3 confirmed shifts` (`completed_shifts_count = 3`); logged bug report in `plans/done/bug-report-app-rating-popup.md`.

### Phase 1: Screen Object (`AppRatingSheetScreen`)

- [x] **1.1** Create `tests/mobile/ds/screens/AppRatingSheetScreen.ts` with iOS-native locators (`~id` → predicate → class chain) and methods:
    - `isRatingPromptVisible(timeoutMs?: number): Promise<boolean>`
    - `waitForRatingPrompt(): Promise<void>`
    - `tapLike(): Promise<void>`
    - `tapDislike(): Promise<void>`
    - `waitForAppStoreSheet(): Promise<void>`
    - `tapRateInAppStore(): Promise<void>`
    - `tapRemindLater(): Promise<void>`
    - `isNativeStoreReviewAlertVisible(timeoutMs?: number): Promise<boolean>`
    - `waitForFeedbackForm(): Promise<void>`
    - `selectFeedbackChip(label: string): Promise<void>`
    - `enterFeedbackComment(text: string): Promise<void>`
    - `tapSubmitFeedback(): Promise<void>`
    - `waitForThankYouSheet(): Promise<void>`
    - `tapCloseThankYou(): Promise<void>`

### Phase 2: E2E Spec & Documentation

- [x] **2.1** Create `tests/e2e/app-rating/appRatingFlow.helper.ts`, `tests/e2e/app-rating/app-rating.positive.e2e.spec.ts` (`[E2E-RATE-001]`), and `tests/e2e/app-rating/app-rating.negative.e2e.spec.ts` (`[E2E-RATE-002]`) with `E2eTelemetry` + Allure steps & screenshots.
- [x] **2.2** Create `tests/e2e/app-rating/README.md` with Run Commands table first, then coverage summary.

### Phase 3: Real iPhone Execution & Debugging

- [x] **3.1** Run `[E2E-RATE-001]` on real iPhone (`dev`, Contractor 2 `306136e5-f89f-4c16-aa88-fffed7b40c50`) with iOS `syslog` capture — reached `completed_shifts_count=3`, popup did NOT appear (0 Firebase/Review app syslog lines).
- [x] **3.2** Run `[E2E-RATE-002]` on real iPhone (`dev`, Contractor 3 `1a2230cf-c360-4030-bc47-bd37079861e6`) — reached `completed_shifts_count=3`, popup did NOT appear.
- [x] **3.3** Generated Allure report with screenshots + syslog and created developer-ready bug report (`plans/done/bug-report-app-rating-popup.md`).

### Phase 4: Quality Gates & Close

- [x] **4.1** Run `npm run registry:sync && npm run wiki:sync && npm run imports:check && npm run lint && npm run typecheck`.
- [x] **4.2** Close plan and move `plans/active/` → `plans/done/`.

---

## 7. Findings & Discovered Weak Spots

- **[Confirmed Requirement — Trigger]:** User confirmed trigger is strictly `≥ 3 confirmed shifts` (ignore Figma's `7 днів після встановлення` note). Any 7-day suppression in `dev` is a bug.
- **[BUG / Not Triggering on `dev` — `E2E-RATE-001` & `E2E-RATE-002`]:** On `2026-11-28` (`dev`), both Contractor 2 (`83655415-416b-460c-b253-f3a1a0b4302c`) and Contractor 3 (`1a2230cf-c360-4030-bc47-bd37079861e6`) completed 3 confirmed shifts (`completed_shifts_count=3`, Shift #3 worked & reported in DS iOS UI and confirmed `agreed` by HR). In BOTH runs, the `"Як вам застосунок?"` rating popup did **NOT** appear. Both contractor accounts and their 3 shifts remain on `dev` for manual inspection.
- **[Pre-flight Risk — TestFlight In-App Review]:** Apple `SKStoreReviewController` may not render or allow submission on TestFlight builds; test will capture screenshot + telemetry to distinguish app trigger failure vs TestFlight OS throttling.
