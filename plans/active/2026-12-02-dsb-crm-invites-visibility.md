# DSB CRM Invites Visibility in Calendar & Multi-Shift Acceptance — Zero-Trust Plan

> **Source of Truth:** Redmine [#23537](https://redmine.eco-n-tech.co.uk/issues/23537) & Figma [node 24609-320300](https://www.figma.com/design/bXhjQrkXHgKolcgb1YJEP7/%D0%94%D0%BE%D0%A1%D0%BF%D1%80%D0%B0%D0%B2%D0%B8-Project-UI-Design-file?node-id=24609-320300&t=GtdjxZO98RJNyDym-4)
> **Plan Mode:** `FULL`
> **Plan Status:** `READY`

## Requirements Matrix (Redmine #23537 + Figma 24609-320300)

| #   | Requirement                                                                                                                                                                                                                                           | Source                   | Verification Layer                                                      |
| :-- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------- | :---------------------------------------------------------------------- |
| R1  | Individual CRM invites appear directly in the `Заплановані` calendar on the shift date as a highlighted confirmation slot card (purple border, category title + `>`, purple badge `Обране для тебе`, time range, `Відмовитися` & `Прийняти` buttons). | Redmine #23537 + Figma   | DSB Mobile UI (`[DSB-INVUI-001]`, `[DSB-INVUI-002]`)                    |
| R2  | Orange pulsing dot/badge appears on the bottom tab bar `Завдання` calendar icon when an active (`invited`) personal invite exists.                                                                                                                    | Redmine #23537 + Figma   | DSB Mobile UI (`[DSB-INVUI-001]`, `[DSB-INVUI-002]`)                    |
| R3  | Orange pulsing dot/badge appears on the `Пропозиції вам` segment control tab when an active personal invite exists.                                                                                                                                   | Redmine #23537 + Figma   | DSB Mobile UI (`[DSB-INVUI-001]`, `[DSB-INVUI-002]`)                    |
| R4  | Single-shift invite: tapping `Прийняти` directly confirms from the calendar slot (sends real `PATCH /v1/mobile/invites/{id}/` with `action: "confirm"`).                                                                                              | Comment #125151          | DSB API (`[DSB-INVITE-001]`) + DSB Mobile UI (`[DSB-INVUI-001]`)        |
| R5  | Multi-shift invite (2+ shifts): tapping `Прийняти` opens the details screen with shift selection list; selecting shift(s) and confirming sends real `PATCH /v1/mobile/invites/{id}/` with `shift_ids`.                                                | Comment #125151          | DSB API (`[DSB-INVITE-002]`) + DSB Mobile UI (`[DSB-INVUI-002]`)        |
| R6  | Declining (`Відмовитися`) an invite sends real `PATCH /v1/mobile/invites/{id}/` with `action: "reject"` and updates backend status to `rejected`.                                                                                                     | Redmine #23537 + OpenAPI | DSB API (`[DSB-INVITE-003]`) + DSB Mobile UI (`[DSB-INVUI-003]`)        |
| R7  | Pulsing badges on both `Завдання` tab bar and `Пропозиції вам` segment disappear once the contractor interacts with all pending invites (confirm or reject).                                                                                          | Redmine #23537           | DSB Mobile UI (`[DSB-INVUI-001]`, `[DSB-INVUI-002]`, `[DSB-INVUI-003]`) |
| R8  | Continuous single-video recording: one H.264 QuickTime MP4 starts before the first positive mobile UI test and stops after the last positive mobile UI test finishes.                                                                                 | User Request             | WDIO Suite Hook + `iosScreenRecorder.ts`                                |

## Goals & Non-Goals

### Goals

- Build a typed, Zod v4-validated `InvitesApi` client (`shared/api/common/invitesApi.ts` + `shared/api/common/schemas/invite.schema.ts`) covering all 7 CRM and mobile invite endpoints.
- Cover DSB CRM invite backend contracts, status transitions (`invited` -> `confirmed` / `rejected`), multi-shift selection, duplicate/invalid state `409`, RBAC/BOLA (`401`/`403`), BVA, and security fuzzing in `tests/api/dsb/crm-invites/`.
- Add DSB iOS Screen Objects (`DsbLoginScreen`, `DsbHomeScreen`, `DsbTasksScreen`) and a pixel-accurate orange badge detector (`shared/helpers/iosBadgeDetector.ts`) for Flutter-painted pulsing dots not exposed in XCUITest XML.
- Cover live real-iPhone DSB UI flows (1-shift direct confirm, 2-shift picker confirm, calendar slot decline, pulsing badges appear/disappear) in `tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts` with **strict fail-on-missing-UI assertions** (no UI->API fallbacks).
- Support suite-level single-video recording (`SAVE_SUITE_VIDEO_PATH`) in `config/wdio.base.conf.ts` so all positive mobile UI tests are captured in ONE continuous MP4 video.

### Non-Goals (Out of Scope)

- Custom push notification sound (`channel_id` / `aps.sound` for `order_invite`) — explicitly deferred by dev in Redmine Comment #125151 to a separate backend task.
- Full shift lifecycle execution (start shift, work hold, stop shift, HR rating/confirmation) — user explicitly requested short, focused verification of invite display and acceptance/rejection only.
- DS (`com.towork`, currently 1.7.8 build 379) — Redmine #23537 targets Project `DoSpravy - Business`, Target Version `Mobile App 1.1.0`, dev `1.1.0 (45)` (`ua.com.dospravy.business.app`).
- CRM Web UI automation for sending invites — order creation and invite dispatch are performed via HR/CRM API as requested.

## Verified Facts (Evidence Ledger)

| Fact / Contract                                                                                                                                                                                                            | Verification Source / Command                                                     | Status     |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------- | :--------- |
| Target app on connected iPhone is DSB `ua.com.dospravy.business.app` version `1.1.0 (45)` matching Redmine #23537 Comment #125151                                                                                          | `xcrun devicectl device info apps --device 00008101-001955D90291001E`             | `VERIFIED` |
| `POST /v1/orders/order/{id}/invites/` with `{ contractor_id }` returns `202` `{ detail: "Invite created.", invite_id: "<uuid>" }` (or `400 {"detail":"Contractor does not match order criteria."}`)                        | Live `dev` DSB & DS API probe + `npm run api:lookup -- invite`                    | `VERIFIED` |
| `GET /v1/orders/order/{id}/invites/` returns `200` array with `{ id, contractor: { id, full_name, age: null\|string\|number, city_desired }, status, reject_reason, invited_at, confirmed_shifts, contractor_shifts: [] }` | Live `dev` API probe                                                              | `VERIFIED` |
| `GET /v1/mobile/invites/` returns `200` paginated `{ count, next, previous, results: [{ invite_id, status, reject_reason, invited_at, confirmed_shifts }] }`                                                               | Live `dev` DSB API probe                                                          | `VERIFIED` |
| `GET /v1/mobile/invites/orders/` returns `200` JSON array `[{ invite_id, invited_at, order: { id, name, client, hourly_rate, address_dict, date_start, date_end, categories, ... } }]`                                     | Live `dev` DSB API probe                                                          | `VERIFIED` |
| `GET /v1/mobile/invites/{id}/` returns `200` `{ invite_id, invited_at, status, reject_reason, order, confirmed_shifts, shifts }`                                                                                           | Live `dev` API probe                                                              | `VERIFIED` |
| `GET /v1/mobile/invites/{id}/shifts/` returns `200` array `[{ id, date_start, date_end, cost_template }]` (future shifts only by default when `include_past=false`)                                                        | Live `dev` API probe + OpenAPI                                                    | `VERIFIED` |
| `PATCH /v1/mobile/invites/{id}/` with `{ action: "confirm", shift_ids: [...] }` returns `200` `{ invite_id, status: "confirmed", reject_reason, invited_at, confirmed_shifts }`                                            | Live `dev` API probe + OpenAPI                                                    | `VERIFIED` |
| DSB iOS login screen uses native `~XX XXX XX XX`, `XCUIElementTypeSwitch` consent checkbox, `~Далі`, OTP `XCUIElementTypeTextField`, post-login `~Пізніше` & `label BEGINSWITH "Обрати"`                                   | Live iPhone dump (`01-dsb-launch.compact.txt`, `01b-dsb-otp-screen.compact.txt`)  | `VERIFIED` |
| DSB iOS `Завдання` bottom tab (`Button id="Завдання\nЗавдання\nЗавдання"`) renders orange pulsing dot visually in PNG while XCUITest XML omits the painted dot                                                             | Live iPhone dump (`02-dsb-home-with-invites.png` vs `.compact.txt`)               | `VERIFIED` |
| `config/wdio.base.conf.ts` stops `iosScreenRecorder` in `afterTest` when `SAVE_VIDEO_PATH` is set; needs `SAVE_SUITE_VIDEO_PATH` guard to allow one continuous suite video                                                 | `read_file` on `config/wdio.base.conf.ts` & `shared/helpers/iosScreenRecorder.ts` | `VERIFIED` |
| Existing files `shared/api/common/ordersApi.ts`, `shared/api/dsb/tenantsApi.ts`, `shared/helpers/iosScreenRecorder.ts`, `config/wdio.base.conf.ts`, `config/wdio.dsb.conf.ts` exist                                        | `read_file`                                                                       | `VERIFIED` |
| Proposed Test IDs `[DSB-INVITE-001..007]` and `[DSB-INVUI-001..003]` do not exist in `docs/test-registry.json`                                                                                                             | Node registry inspection                                                          | `VERIFIED` |

## Architectural Trade-offs

- **Option A (Chosen):** Create a shared `InvitesApi` + strict Zod v4 schemas under `shared/api/common/` (reusable by both DSB and future DS invite suites), keep API contract/security tests in `tests/api/dsb/crm-invites/`, place DSB screen objects in `tests/mobile/dsb/screens/` and live iOS UI specs in `tests/mobile/dsb/specs/crm-invites/`, add a reusable `iosBadgeDetector.ts` helper for visual orange-dot checks (multi-frame sampling to handle pulsing animation), and add `SAVE_SUITE_VIDEO_PATH` support in `config/wdio.base.conf.ts` for single-file suite video recording.
    - _Pros:_ Zero code duplication, strict separation of DS vs DSB screen objects, zero-trust visual verification of pulsing badges, true continuous single-video capture across all positive UI tests, and full `run:tests` compatibility (`npm run run:tests -- dsb` and `npm run run:tests -- api`).
    - _Cons:_ Requires PNG decoding in `iosBadgeDetector.ts` (easily done via pure Node `zlib.inflateSync` PNG parser with zero external npm dependencies).
- **Option B (Rejected):** Rely solely on XCUITest XML for pulsing badges and per-test `SAVE_VIDEO_PATH` recording.
    - _Why rejected:_ Flutter does not expose the painted orange pulsing dots in XCUITest accessibility XML (verified live), so XML-only checks would be blind; per-test `SAVE_VIDEO_PATH` cuts the video between Test 1 and Test 2, violating the explicit user requirement for one continuous video across all positive UI tests.
- **10x Change-Cost & Negative Constraints:**
    - All invite endpoint paths, status enums, and Zod contracts live in ONE place (`shared/api/common/schemas/invite.schema.ts` + `shared/api/common/invitesApi.ts`).
    - DO NOT hardcode URLs, phones, OTPs, or store/category IDs in specs — resolve dynamically via `requireDsbShiftApiEnv()` and `TenantsApi.resolveStoreMatchingCategories()`.
    - DO NOT add UI->API fallback branches in mobile UI specs: if the calendar slot, `Обране для тебе` badge, `Прийняти`/`Відмовитися` buttons, pulsing dots, or multi-shift picker do not render, the test MUST fail.
    - DO NOT use `driver.pause()`, `browser.pause()`, or deep relative imports (`../../`).

## Tasks & Dependency Graph

### T1: Typed Invites API Client & Strict Zod v4 Schemas `[parallel]`

- **Files:**
    - Create: `shared/api/common/schemas/invite.schema.ts`
    - Create: `shared/api/common/invitesApi.ts`
- **Details:**
    - Define strict Zod v4 schemas matching verified live responses (`INVITE_STATUSES`, `createOrderInviteResponseSchema`, `crmOrderInviteSchema`, `crmOrderInviteListSchema`, `mobileInviteSummarySchema`, `mobileInvitesPageSchema`, `mobileInvitedOrderItemSchema`, `mobileInvitedOrdersListSchema`, `mobileInviteShiftSchema`, `mobileInviteDetailSchema`, `mobileInviteActionResponseSchema`). Ensure required non-optional fields so `npm run test:mutation` kills all mutants.
    - Implement `InvitesApi` supporting `authOverrides` (works for both DSB and DS): `createInviteAsCrm`, `listOrderInvitesAsCrm`, `listMobileInvites`, `listMobileInviteOrders`, `getMobileInviteDetail`, `listMobileInviteShifts`, `confirmInviteAsContractor`, `rejectInviteAsContractor`, and `probeRaw` for negative/security tests.
- [x] Step 1: Create `shared/api/common/schemas/invite.schema.ts` and `shared/api/common/invitesApi.ts`.
- [x] Step 2: Verify via: `npm run test:mutation && npm run typecheck`

### T2: DSB CRM Invites API Test Suite (Positive + Negative/Security) `[depends: T1]`

- **Files:**
    - Create: `tests/api/dsb/crm-invites/crm-invites.positive.api.spec.ts`
    - Create: `tests/api/dsb/crm-invites/crm-invites.negative.api.spec.ts`
    - Create: `tests/api/dsb/crm-invites/README.md`
- **Test IDs & Tags:**
    - `[DSB-INVITE-001]` `@dsb_api @smoke @regression @mutating @positive @orders` — 1-shift order CRM invite -> appears in CRM & mobile endpoints -> contractor confirms -> status `invited` -> `confirmed`, `confirmed_shifts` matches shift ID
    - `[DSB-INVITE-002]` `@dsb_api @regression @mutating @positive @orders` — 2-shift future order CRM invite -> detail & `/shifts/` return both shifts -> contractor confirms 1 selected shift -> status `confirmed` with exact selected shift
    - `[DSB-INVITE-003]` `@dsb_api @regression @mutating @positive @orders` — CRM invite -> contractor rejects with `reject_reason` -> status `invited` -> `rejected` persisted in mobile & CRM lists
    - `[DSB-INVITE-004]` `@dsb_api @regression @mutating @positive @orders` — Duplicate invite returns `409 Conflict`; re-confirming or re-rejecting already handled invite returns `409 Conflict`
    - `[DSB-INVITE-005]` `@dsb_api @regression @mutating @negative @security @orders` — Unauthenticated `401` across all invite routes + RBAC (`403`: contractor cannot create CRM invite; BOLA/IDOR: contractor 2 cannot read/patch contractor 1's invite) + zero info leak
    - `[DSB-INVITE-006]` `@dsb_api @regression @mutating @negative @boundary @orders` — Invalid UUID (`400`/`404`), invalid `action` enum, confirm with empty/non-existent `shift_ids`, missing `contractor_id`
    - `[DSB-INVITE-007]` `@dsb_api @regression @mutating @negative @security @orders` — Security fuzzing payloads (`SECURITY_FUZZ_PAYLOADS`) in `reject_reason` & `contractor_id` never cause 5xx or server info leaks
- [x] Step 1: Author positive & negative API specs with Redmine `#23537` URL in `test.describe`, `@shared/fixtures/apiTest.js` (`cleanup`, `leaseSlot`), and `README.md`.
- [ ] Step 2: Verify via: `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/crm-invites`

### T3: Suite-Level Continuous iOS Video Recording & Orange Badge Detector `[parallel]`

- **Files:**
    - Modify: `config/wdio.base.conf.ts`
    - Modify: `config/wdio.dsb.conf.ts`
    - Create: `shared/helpers/iosBadgeDetector.ts`
- **Details:**
    - In `config/wdio.base.conf.ts`: when `process.env.SAVE_SUITE_VIDEO_PATH` is set, skip per-test `startRecordingScreen` in `beforeTest` and skip per-test `stopIosScreenRecording` / `stopRecordingScreen` in `afterTest` so a suite-level `before()`/`after()` recording runs uninterrupted across all tests in the file.
    - In `config/wdio.dsb.conf.ts`: increase `mochaOpts.timeout` to `300000` for multi-test real-device invite suites.
    - Create `shared/helpers/iosBadgeDetector.ts`: zero-dependency Node `zlib` PNG decoder that samples a region of interest (scaled by device pixel ratio `pngWidth / windowWidth`) across multiple frames (polling to account for pulsing opacity) and counts orange badge pixels (`R >= 210, G >= 115 && G <= 195, B <= 90, R - B >= 120`) to verify orange pulsing badges are present or absent on `Завдання` tab and `Пропозиції вам` segment.
- [x] Step 1: Update `config/wdio.base.conf.ts`, `config/wdio.dsb.conf.ts`, and create `shared/helpers/iosBadgeDetector.ts`.
- [x] Step 2: Verify via: `npm run typecheck && npm run lint`

### T4: DSB iOS Screen Objects for Auth, Home & Calendar Invites `[depends: T3]`

- **Files:**
    - Create: `tests/mobile/dsb/screens/DsbLoginScreen.ts`
    - Create: `tests/mobile/dsb/screens/DsbHomeScreen.ts`
    - Create: `tests/mobile/dsb/screens/DsbTasksScreen.ts`
- **Details:**
    - `DsbLoginScreen`: handles DSB onboarding (`Далі`/`Почати`), native phone login (`~XX XXX XX XX`, consent `XCUIElementTypeSwitch`, `~Далі`), OTP entry (`XCUIElementTypeTextField`), post-login PIN sheet (`~Пізніше`), specialization picker (`label BEGINSWITH "Обрати"`), coach marks (`1/5..5/5`), and address tooltip.
    - `DsbHomeScreen`: waits for authenticated DSB home, taps `Завдання` bottom tab, exposes `hasTasksTabInviteBadge()` using `iosBadgeDetector` on the `Завдання` tab button bounding rect.
    - `DsbTasksScreen`: verifies `Заплановані` & `Пропозиції вам` segment control, exposes `hasOffersSegmentInviteBadge()`, locates calendar invite slot card by category title (checking `Обране для тебе` badge, time slot, `Відмовитися`, `Прийняти`), taps `Прийняти` or `Відмовитися` on the specific card, and handles multi-shift details screen (verifying shift list is displayed, selecting a shift, and confirming).
- [x] Step 1: Create `DsbLoginScreen.ts`, `DsbHomeScreen.ts`, and `DsbTasksScreen.ts` using strict iOS XCUITest locators (no XPath, no `driver.pause`).
- [x] Step 2: Verify via: `npm run typecheck && npm run lint && npm run audit:tests`

### T5: DSB Mobile Live UI Invite Spec (Single Continuous Video) & Repo Sync `[depends: T1, T4]`

- **Files:**
    - Create: `tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts`
    - Create: `tests/mobile/dsb/specs/crm-invites/README.md`
- **Test IDs & Tags:**
    - `[DSB-INVUI-001]` `@dsb @regression @positive @mutating @orders` — 1-shift CRM invite: API creates 1-shift future order + sends CRM invite -> DSB app shows orange pulsing dot on `Завдання` tab & `Пропозиції вам` segment -> calendar `Заплановані` renders invite slot (`Обране для тебе`, time, `Відмовитися`, `Прийняти`) -> tap `Прийняти` -> confirms directly without opening shift picker -> real backend status becomes `confirmed` -> pulsing dots disappear.
    - `[DSB-INVUI-002]` `@dsb @regression @positive @mutating @orders` — Multi-shift (2 shifts) CRM invite: API creates 2-shift future order + sends CRM invite -> DSB app shows pulsing badges + calendar invite slot -> tap `Прийняти` -> opens details screen with shift selection list -> select shift & confirm -> real backend status becomes `confirmed` with selected shift -> pulsing dots disappear.
    - `[DSB-INVUI-003]` `@dsb @regression @positive @mutating @orders` — Decline CRM invite from calendar slot: API creates 1-shift future order + sends CRM invite -> tap `Відмовитися` -> real backend status becomes `rejected` -> pulsing dots disappear.
- **Continuous Video Recording:**
    - `before(...)` calls `startIosScreenRecording(suiteVideoPath)` (defaulting to `logs/videos/dsb-crm-invites-<timestamp>.mp4` or `process.env.SAVE_SUITE_VIDEO_PATH`); `after(...)` calls `stopIosScreenRecording()` and attaches the single MP4 to Allure.
- [x] Step 1: Author `crm-invites.positive.spec.ts` and `README.md` (with Redmine `#23537` URL in `describe`), ensuring `CleanupRegistry` cleans up all created orders in `afterEach`.
- [x] Step 2: Run `npm run registry:sync && npm run wiki:sync && npm run repo:map && npm run verify`.
- [x] Step 3: Execute live API tests + live DSB iOS UI tests on real iPhone (`SAVE_SUITE_VIDEO_PATH=logs/videos/dsb-crm-invites.mp4`) and record exact results & any discovered app bugs in `Findings & Discovered Weak Spots`.

## Review Focus (Top Failure Modes)

1. **Calendar invite slot missing or not rendering on `Заплановані` (real app bug risk):** During live discovery on DSB 1.1.0 (45), `чт 3` / `пт 4` initially showed `"Вільний день"` on `Заплановані` while `Завдання` tab showed the orange dot and `Пропозиції в...` truncated. `[DSB-INVUI-001]` and `[DSB-INVUI-002]` MUST strictly assert visibility of the calendar invite card, `Обране для тебе`, `Прийняти`, `Відмовитися`, and orange badges — and FAIL loudly if the app does not render them per Figma!
2. **Pulsing badge animation phase flakiness:** Because the orange dot pulses, a single screenshot might catch low opacity; `iosBadgeDetector.ts` must sample multiple frames over ~1.5s when checking presence, and verify absence across consecutive frames after interaction.
3. **Past-shift filtering on `GET /v1/mobile/invites/{id}/shifts/`:** Shifts scheduled in the past are hidden by default (`include_past=false`); all test orders MUST schedule future dates (`tomorrow` / `+2 days`) so both single-shift and 2-shift orders always have active selectable shifts regardless of execution hour.
4. **Per-test video hook cutting continuous recording:** Without the `SAVE_SUITE_VIDEO_PATH` guard in `config/wdio.base.conf.ts`, `afterTest` would stop the recording after Test 1; T3 ensures ONE uninterrupted MP4 covers all positive UI tests.
5. **Leaked orders / active invites polluting next test:** Any leftover `invited` order from a previous test would keep the pulsing badge visible after Test 1 confirms its invite; `beforeEach` must ensure clean baseline (reject/cleanup any pre-existing AQA test invites or cleanup in `afterEach` via `CleanupRegistry`).

## Findings & Discovered Weak Spots

- _(Discovery — 2026-12-02)_ Redmine #23537 targets **DSB** (`ua.com.dospravy.business.app`, dev `1.1.0 (45)`), NOT DS (`com.towork`, `1.7.8 (379)`).
- _(Discovery — 2026-12-02)_ Live `GET /v1/orders/order/{id}/invites/` returns `contractor.age: null` and `contractor_shifts: []` (array), differing from Swagger which declared both as strings.
- _(Live API Bug — 2026-12-02)_ `[DSB-INVITE-006]` caught a real backend bug: `GET /v1/mobile/invites/not-a-uuid/` returns `500 Internal Server Error` instead of `400`/`404`. All other 6/7 API tests (`[DSB-INVITE-001..005]`, `[DSB-INVITE-007]`) PASSED on live `dev`.
- _(Live UI Bug — 2026-12-02, DSB `1.1.0 (45)`, video `logs/videos/dsb-crm-invites.mp4`, 51.3s)_ Both `[DSB-INVUI-001]` (1-shift today, `Вантажник`) and `[DSB-INVUI-002]` (multi-shift 8 days, `Двірник`) PASSED pulsing orange dots on `Завдання` bottom tab + `Пропозиції вам` segment and rendered the invited cards inside `Пропозиції вам`, then FAILED loudly as designed on `Заплановані` calendar: both showed `"Вільний день"` instead of the highlighted purple CRM invite slot (`Обране для тебе`, `Відмовитися`, `Прийняти`).
