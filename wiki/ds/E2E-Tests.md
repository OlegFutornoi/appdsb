# E2E Cross-System Tests (HR API + CRM API + DS iOS)

> Auto-generated from `tests/e2e/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Наскрізні інтеграційні сценарії, що поєднують API кабінетів HR/CRM із реальним iPhone (WDIO + Appium XCUITest).

## Зміст

- [`analytics`](#analytics)
- [`app-rating`](#app-rating)
- [`milestone-push`](#milestone-push)
- [`shift-lifecycle`](#shift-lifecycle)

---

<a id="analytics"></a>

## DS Mobile Analytics E2E Tests (`#23500`)

### Run Commands

> Requires unlocked real iPhone (`ДоСправи DEV`) with Wi-Fi HTTP proxy pointing to Mac Proxyman (`proxyman-cli proxy-host`, SSL Proxying enabled for target API domain).

| Scenario                                   | Command                                                                                                  |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Live iPhone + Proxyman Analytics E2E (dev) | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/analytics/ds-analytics-events.positive.e2e.spec.ts` |

### Coverage

- **`ds-analytics-events.positive.e2e.spec.ts`**:
    - `[E2E-ANALYTICS-001]` Cold-launches `com.towork`, switches SERP ↔ Map, opens JDP & taps Apply (no shift selected), navigates all 4 bottom tabs, captures `POST /api/v1/analytics/sessions/events/` via Proxyman HAR, and validates headers, `accepted`/`rejected`, and Zod schemas for `session_onboarding`, `session_search`, `session_search_action`, `session_jdp`, `session_jdp_action`, and `session_action`.

---

<a id="app-rating"></a>

## App Rating Popup (E2E — DS iOS + HR/CRM API)

Cross-system E2E tests verifying the **"Як вам застосунок?"** rating prompt triggered after a contractor completes and receives HR confirmation for **3 consecutive shifts** directly in the **До Справи (DS)** iOS app.

### Run Commands

| Scenario / Suite                                                    | Command                                                                                                |
| :------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------- |
| Positive branch (`[E2E-RATE-001]` — «Подобається» → App Store)      | `npm run run:tests -- --env=dev --spec=tests/e2e/app-rating/app-rating.positive.e2e.spec.ts`           |
| Negative branch (`[E2E-RATE-002]` — «Є зауваження» → Feedback form) | `npm run run:tests -- --env=dev --spec=tests/e2e/app-rating/app-rating.negative.e2e.spec.ts`           |
| Positive branch with auto-cleanup                                   | `npm run run:tests -- --env=dev --spec=tests/e2e/app-rating/app-rating.positive.e2e.spec.ts --cleanup` |
| Negative branch with auto-cleanup                                   | `npm run run:tests -- --env=dev --spec=tests/e2e/app-rating/app-rating.negative.e2e.spec.ts --cleanup` |

> **Pre-requisites:** Real iPhone connected via USB with **До Справи** TestFlight build installed and Appium running (`npm run appium`).

### Coverage Summary

- **`app-rating.positive.e2e.spec.ts`** (`DS_CONTRACTOR_2_PHONE`):
    - **`[E2E-RATE-001]`** (`@e2e @ds @regression @positive @mutating @orders`): Fast API setup (registers fresh Contractor 2 + completes/confirms Shifts 1 & 2 + assigns Shift 3), logs into DS iOS UI (asserting no popup at 2 shifts), completes Shift 3 in UI → HR confirms → captures screenshot + iOS Firebase `syslog` → verifies **"Як вам застосунок?"** appears → taps **"Подобається"** → **"Оцініть нас у App Store"** → **"Оцінити застосунок"** (In-App Review).
- **`app-rating.negative.e2e.spec.ts`** (`DS_CONTRACTOR_3_PHONE`):
    - **`[E2E-RATE-002]`** (`@e2e @ds @regression @negative @mutating @orders`): Fast API setup (registers fresh Contractor 3 + completes/confirms Shifts 1 & 2 + assigns Shift 3), logs into DS iOS UI (asserting no popup at 2 shifts), completes Shift 3 in UI → HR confirms → captures screenshot + iOS Firebase `syslog` → verifies **"Як вам застосунок?"** appears → taps **"Є зауваження"** → selects chip **"Зручність"** + enters feedback text on **"Що можна покращити?"** → **"Відправити відгук"** → **"Дякуємо!"** → **"Закрити"**.

---

<a id="milestone-push"></a>

## Push Notifications E2E Suite (DS iOS)

### Run Commands

| Scenario / Suite                                             | Command                                                                                                                       |
| :----------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------- |
| **New Offer Push Smoke (`[E2E-PUSH-002]`, ~1m)**             | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/milestone-push/new-offer-push.positive.e2e.spec.ts`                      |
| **Shift End Reminder `-5m` (`[E2E-PUSH-003]`, ~2–5m)**       | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/milestone-push/shift-reminder-end-push.positive.e2e.spec.ts`             |
| **5th Finished Shift Push (`[E2E-PUSH-001]`, keep data)**    | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/milestone-push/fifth-finished-shift-push.positive.e2e.spec.ts`           |
| **5th Finished Shift Push (`[E2E-PUSH-001]`, with cleanup)** | `npm run run:tests -- e2e --env=dev --cleanup --spec=tests/e2e/milestone-push/fifth-finished-shift-push.positive.e2e.spec.ts` |
| **All Push E2E Tests**                                       | `npm run run:tests -- e2e --env=dev --spec="tests/e2e/milestone-push/*.e2e.spec.ts"`                                          |

### Coverage Summary

- **`new-offer-push.positive.e2e.spec.ts`**
    - **`[E2E-PUSH-002]`** (`@e2e @ds @smoke @regression @positive @mutating @orders`): Fast canary test verifying end-to-end iOS push delivery (device token registration + SpringBoard Notification Center card + iOS `apsd` syslog) right after CRM approves a matching vacancy (`change-status -> active`).
- **`shift-reminder-end-push.positive.e2e.spec.ts`**
    - **`[E2E-PUSH-003]`** (`@e2e @ds @regression @positive @mutating @orders`): Beat-aligned short-shift test (`date_end = nextBeatTick + 5m`) verifying that a contractor in `working` state receives the **`REMINDER_END`** push (**«Завершення зміни 🙌🏻»** / _«Натисніть «Завершити зміну», щоб усе зарахувалося.»_) 5 minutes before `date_end`, then finishes the shift in DS iOS UI and confirms via HR API.
- **`fifth-finished-shift-push.positive.e2e.spec.ts`**
    - **`[E2E-PUSH-001]`** (`@e2e @ds @regression @positive @mutating @orders`): Registers fresh Contractor 2 via API, completes Shifts #1–#4 via API with HR ratings (`5, 4, 5, 5`) submitted before confirmation (`agreed`), logs into DS iOS on a real iPhone (verifying `GET /v1/notifications/uids/` push token registration + moderation canary push), executes Shift #5 in DS iOS UI (`Start → Hold → Stop → Report`), submits HR rating `5` + confirms `agreed` (`completed_shifts_count == 5`), opens **"Завдання"** → confirmed Shift #5 (**"Зміну підтверджено"**), and runs a 5-layer push check for **`FIFTH_FINISHED_SHIFT`** (`🏆 Ви — надійний виконавець!`).

---

<a id="shift-lifecycle"></a>

## E2E — Cross-System Shift Lifecycle (`tests/e2e/shift-lifecycle/`)

### Команди запуску

| Тест                                                              | Команда                                                                                                          |
| :---------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------- |
| Повний гібридний E2E на iPhone (залишити дані в HR)               | `npm run run:tests -- --env=dev --spec=tests/e2e/shift-lifecycle/full-shift-flow.positive.e2e.spec.ts`           |
| Повний гібридний E2E на iPhone + автоочистка контрактора й ордера | `npm run run:tests -- --env=dev --cleanup --spec=tests/e2e/shift-lifecycle/full-shift-flow.positive.e2e.spec.ts` |
| Усі E2E-тести                                                     | `npm run test:e2e`                                                                                               |

> Потребує підключений та розблокований реальний iPhone із TestFlight-збіркою **До Справи (DS)**. Таймінги керуються централізовано через `config/shiftTestConfig.ts`.

### Що покриває

- **`full-shift-flow.positive.e2e.spec.ts`** (`[E2E-SHIFT-001]`): крос-системний тест **HR API ↔ CRM API ↔ реальний iOS-додаток DS** — HR створює вакансію з реальної спеціалізації контрактора → CRM модерує → контрактор логіниться на iPhone, знаходить вакансію, обирає день і слот часу, відгукується → HR підтверджує відгук → перевірка картки в табі «Завдання» → старт зміни на iPhone → утримання (`SHIFT_WORK_HOLD_SECONDS`) → стоп → відправка на перевірку → HR підтверджує `agreed` → аудит сповіщень, білінгу, лічильників та опціональна очистка (`--cleanup`).

---
