# API — Shift Lifecycle (`tests/api/ds/shift-lifecycle/`)

## Команди запуску

| Тест                                                                                            | Команда                                                                                                             |
| :---------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------ |
| Повний позитивний цикл зміни (залишити дані в HR)                                               | `npm run run:tests -- --env=dev --spec=tests/api/ds/shift-lifecycle/full-shift-flow.positive.api.spec.ts`           |
| Повний позитивний цикл зміни + автоочистка контрактора й ордера                                 | `npm run run:tests -- --env=dev --cleanup --spec=tests/api/ds/shift-lifecycle/full-shift-flow.positive.api.spec.ts` |
| Базові негативні / FSM / RBAC перевірки (`[API-SHIFT-002]`)                                     | `npm run run:tests -- --env=dev --spec=tests/api/ds/shift-lifecycle/shift-lifecycle.negative.api.spec.ts`           |
| Створення ордера BVA + Cross-Company IDOR (`[API-SHIFT-003..004]`)                              | `npm run run:tests -- --env=dev --spec=tests/api/ds/shift-lifecycle/order-creation.negative.api.spec.ts`            |
| Модерація RBAC + невалідні статуси (`[API-SHIFT-005]`)                                          | `npm run run:tests -- --env=dev --spec=tests/api/ds/shift-lifecycle/moderation.negative.api.spec.ts`                |
| Конкурентність, переповнення слоту та минула зміна (`[API-SHIFT-006..008]`)                     | `npm run run:tests -- --env=dev --spec=tests/api/ds/shift-lifecycle/apply-concurrency.negative.api.spec.ts`         |
| Призначення, `withdraw` після `assign`, `refuse` під час `working` (`[API-SHIFT-009]`)          | `npm run run:tests -- --env=dev --spec=tests/api/ds/shift-lifecycle/assignment.negative.api.spec.ts`                |
| Невалідні переходи зміни + зловживання `add-time` (`[API-SHIFT-010..011]`)                      | `npm run run:tests -- --env=dev --spec=tests/api/ds/shift-lifecycle/shift-transit.negative.api.spec.ts`             |
| Імутабельність після `agreed`, BOLA/IDOR між контракторами, BVA оцінок (`[API-SHIFT-012..013]`) | `npm run run:tests -- --env=dev --spec=tests/api/ds/shift-lifecycle/confirmation-security.negative.api.spec.ts`     |
| Усі API-тести змін (паралельно з `--cleanup`)                                                   | `npm run run:tests -- --env=dev --cleanup --tag=@ds_api,@orders`                                                    |

> Таймінги (`SHIFT_START_OFFSET_MINUTES`, `SHIFT_DURATION_HOURS`, `SHIFT_DAYS_COUNT`, `SHIFT_WORK_HOLD_SECONDS`) налаштовуються централізовано в `config/shiftTestConfig.ts` або через `.env`.

## Що покриває

- **`full-shift-flow.positive.api.spec.ts`** (`[API-SHIFT-001]`): швидкий наскрізний цикл без iPhone (3 реальні спеціалізації контрактора → HR створює вакансію → CRM модерує → відгук → HR підтверджує → старт/15 с/стоп/на перевірку → HR підтверджує `agreed` → аудит сповіщень `contractor_shift_applied`, `shift_needs_approval`, білінгу, лічильників профілю та `--cleanup`).
- **`shift-lifecycle.negative.api.spec.ts`** (`[API-SHIFT-002]`): блокування відгуку на немодероване замовлення (`400`), дубля відгуку (`400`), невалідних FSM-переходів (`start` до `assign`, `agreed` до `report`, `report` до `stop`) та RBAC-викликів контрактором (`403`).
- **`order-creation.negative.api.spec.ts`** (`[API-SHIFT-003]`, `[API-SHIFT-004]`): BVA створення замовлення (минула дата, `amount=0`, від'ємна ставка, не-leaf категорія, порожній `order_time`) та cross-company IDOR (спроба HR створити ордер для чужої компанії).
- **`moderation.negative.api.spec.ts`** (`[API-SHIFT-005]`): блокування самоактивації ордера HR (`403`), невалідного enum статусу та відгуку на `paused`-замовлення.
- **`apply-concurrency.negative.api.spec.ts`** (`[API-SHIFT-006]`..`[API-SHIFT-008]`): паралельний race condition на відгук (`Promise.all`), переповнення 1-місного слоту (`amount=1`), відгук на минулу зміну.
- **`assignment.negative.api.spec.ts`** (`[API-SHIFT-009]`): `withdraw` після `assigned`, `refuse` під час `working`.
- **`shift-transit.negative.api.spec.ts`** (`[API-SHIFT-010]`, `[API-SHIFT-011]`): невалідні переходи `transit` (`pause` з `assigned`, подвійний `start`/`stop`/`report`, `resume` з `working`) та BVA на `add-time`.
- **`confirmation-security.negative.api.spec.ts`** (`[API-SHIFT-012]`, `[API-SHIFT-013]`): імутабельність після `agreed` (подвійний `agreed`, перехід `agreed → compliance`, невалідний рейтинг `-1`/`6`) та BOLA/IDOR між контракторами.
