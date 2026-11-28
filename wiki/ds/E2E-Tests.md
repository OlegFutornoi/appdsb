# E2E Cross-System Tests (HR API + CRM API + DS iOS)

> Auto-generated from `tests/e2e/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Наскрізні інтеграційні сценарії, що поєднують API кабінетів HR/CRM із реальним iPhone (WDIO + Appium XCUITest).

## Зміст

- [`shift-lifecycle`](#shift-lifecycle)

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
