# E2E Cross-System Tests (HR API + CRM API + DS iOS)

> Auto-generated from `tests/e2e/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Наскрізні інтеграційні сценарії, що поєднують API кабінетів HR/CRM із реальним iPhone (WDIO + Appium XCUITest).

## Зміст

- [`app-rating`](#app-rating)
- [`shift-lifecycle`](#shift-lifecycle)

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
