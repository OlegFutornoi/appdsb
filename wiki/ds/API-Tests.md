# API Tests (Backend Contracts, Lifecycle & Security)

> Auto-generated from `tests/api/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Швидкі headless API-тести на Playwright + Zod v4. Не потребують iPhone.

## Зміст

- [`analytics`](#analytics)
- [`auth`](#auth)
- [`billing`](#billing)
- [`contractors`](#contractors)
- [`dsb-shift-lifecycle`](#dsb-shift-lifecycle)
- [`security`](#security)
- [`shift-lifecycle`](#shift-lifecycle)

---

<a id="analytics"></a>

## DS Mobile Analytics Sessions API Tests (`#23500` / `#23465`)

### Run Commands

| Scenario                             | Command                                                                                                |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Positive batch & deduplication (dev) | `npm run run:tests -- api --env=dev --spec=tests/api/analytics/session-analytics.positive.api.spec.ts` |
| Negative & boundary checks (dev)     | `npm run run:tests -- api --env=dev --spec=tests/api/analytics/session-analytics.negative.api.spec.ts` |
| All DS Analytics API tests           | `npm run run:tests -- api --env=dev --spec=tests/api/analytics`                                        |

### Coverage

- **`session-analytics.positive.api.spec.ts`**:
    - `[API-ANALYTICS-001]` Verifies `POST /v1/analytics/sessions/events/` accepts a multi-table batch (`session_onboarding`, `session_search`, `session_search_action`, `session_jdp`, `session_jdp_action`, `session_action`).
    - `[API-ANALYTICS-002]` Verifies same-second distinct `event_id` preservation, `event_id` retry idempotency, and per-event `rejected` isolation on mixed batches.
- **`session-analytics.negative.api.spec.ts`**:
    - `[API-ANALYTICS-003]` Verifies missing/malformed `X-Install-ID` (`400`), batch size `>50` limit (`400`/`422`), and expired-JWT tolerance (`200`/`201`) without `5xx` leaks.

---

<a id="auth"></a>

## API — Auth (`tests/api/auth/`)

### Команди запуску

| Тест                                                  | Команда                                                                              |
| :---------------------------------------------------- | :----------------------------------------------------------------------------------- |
| Позитивний (логін CRM + Zod-контракт ордерів)         | `npm run run:tests -- --env=dev --spec=tests/api/auth/crm-auth.positive.api.spec.ts` |
| Негативний (невалідні креentials / malformed payload) | `npm run run:tests -- --env=dev --spec=tests/api/auth/crm-auth.negative.api.spec.ts` |
| Усі auth API-тести                                    | `npm run run:tests -- --env=dev --tag=@ds_crm_api,@auth`                             |
| Prod-safe smoke                                       | `npm run run:tests -- --env=prod --tag=@ds_crm_api,@smoke`                           |

### Що покриває

- **`crm-auth.positive.api.spec.ts`** (`[API-AUTH-001]`): авторизація CRM-агента через `POST /v1/users/login/` та отримання списку ордерів із суворою Zod-валідацією.
- **`crm-auth.negative.api.spec.ts`** (`[API-AUTH-002]`, `[API-AUTH-003]`): відхилення невалідних креденшалів (`400/401`), порожніх і некоректних JSON-пейлоадів.

---

<a id="billing"></a>

## DSB Billing & Invoices API Tests (`#23169`)

### Run Commands

| Scenario                            | Command                                                                                          |
| ----------------------------------- | ------------------------------------------------------------------------------------------------ |
| Positive + PDF & Math (dev)         | `npm run run:tests -- api --env=dev --spec="tests/api/billing/billing.positive.api.spec.ts"`     |
| Positive + PDF & Math (staging)     | `npm run run:tests -- api --env=staging --spec="tests/api/billing/billing.positive.api.spec.ts"` |
| Negative, RBAC & Boundary (dev)     | `npm run run:tests -- api --env=dev --spec="tests/api/billing/billing.negative.api.spec.ts"`     |
| Negative, RBAC & Boundary (staging) | `npm run run:tests -- api --env=staging --spec="tests/api/billing/billing.negative.api.spec.ts"` |
| All DSB Billing API tests           | `npm run run:tests -- api --env=staging --spec=tests/api/billing`                                |

### Coverage

- **`billing.positive.api.spec.ts`**:
    - `[DSB-BILLING-001]` Validates `GET /v1/tenants/billing/` Zod contract, flat-tier calculation, `next_tier_at`, and tenant `requisites`.
    - `[DSB-BILLING-002]` Validates `GET /v1/tenants/billing/snapshots/` and `.../snapshots/<id>/` contracts, VAT 20%, NBU rate conversion, HTTPS PDF URLs, and contractor breakdown.
    - `[DSB-BILLING-003]` Downloads `rakhunok-YYYY-MM.pdf`, verifies `200 application/pdf`, VAT 20%, totals, customer requisites, and formatting hygiene.
    - `[DSB-BILLING-004]` Downloads `zvit-YYYY-MM.pdf`, verifies NBU date/rate, tier table, active contractors table, and absence of removed Figma detail link.
- **`billing.negative.api.spec.ts`**:
    - `[DSB-BILLING-005]` Verifies `401` on all 5 billing endpoints without auth.
    - `[DSB-BILLING-006]` Verifies BFLA `403` for CRM Agent, HR, and Contractor roles across all 5 endpoints.
    - `[DSB-BILLING-007]` Verifies `404` on non-existent UUIDs, `[400, 404]` on malformed/SQLi IDs, and negative pagination bounds without `5xx` leaks.

---

<a id="contractors"></a>

## API — Contractors Registration (`tests/api/contractors/`)

### Команди запуску

| Тест                                                                   | Команда                                                                                                    |
| :--------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------- |
| Позитивний (створення контрактора + max collection BVA)                | `npm run run:tests -- --env=dev --spec=tests/api/contractors/contractor-registration.positive.api.spec.ts` |
| Негативний (BVA, дублікат телефону, не-leaf категорії, type confusion) | `npm run run:tests -- --env=dev --spec=tests/api/contractors/contractor-registration.negative.api.spec.ts` |
| Усі API-тести реєстрації                                               | `npm run run:tests -- --env=dev --tag=@ds_crm_api,@registration`                                           |

### Що покриває

- **`contractor-registration.positive.api.spec.ts`** (`[API-REG-001]`, `[API-REG-007]`): створення контрактора через CRM API з динамічними спеціалізаціями (та граничний кейс — усі затверджені спеціалізації), перевірка збереження в БД і повний cleanup.
- **`contractor-registration.negative.api.spec.ts`** (`[API-REG-002]`..`[API-REG-006]`, `[API-REG-008]`): відсутні обов'язкові поля, граничні довжини імені/міста, дублікат телефону, `null`/type-confusion пейлоади, відхилення не-leaf категорій (Level-0/Level-1).

---

<a id="dsb-shift-lifecycle"></a>

## API-тести життєвого циклу змін DSB (`tests/api/dsb-shift-lifecycle/`)

### Команди запуску

| Сценарій / Область                                                                         | CLI-команда                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Повний цикл DSB — Контрактор 1 (за замовчуванням, замовлення зберігається)                 | `npm run run:tests -- api --env=dev --spec="tests/api/dsb-shift-lifecycle/full-shift-flow.positive.api.spec.ts"`                                                                                             |
| Повний цикл DSB — Контрактор 2 (замовлення зберігається)                                   | `DSB_CONTRACTOR_SLOT=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb-shift-lifecycle/full-shift-flow.positive.api.spec.ts"`                                                                       |
| Повний цикл DSB — 5 годин відпрацювання через `new_time` (швидкий прогін, утримання 2 сек) | `SHIFT_DURATION_HOURS=5 SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb-shift-lifecycle/full-shift-flow.positive.api.spec.ts"`                                            |
| Повний цикл DSB — з автоматичним очищенням (видаленням) створеного замовлення              | `npm run run:tests -- api --env=dev --spec="tests/api/dsb-shift-lifecycle/full-shift-flow.positive.api.spec.ts" --cleanup`                                                                                   |
| Повний цикл DSB — Контрактор 2 з усіма параметрами (5 год, утримання 2 сек, автоочищення)  | `DSB_CONTRACTOR_SLOT=2 SHIFT_DURATION_HOURS=5 SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb-shift-lifecycle/full-shift-flow.positive.api.spec.ts" --cleanup`            |
| Недомашній магазин (штрихкод ECC) — Контрактор 3 (Stage, замовлення зберігається)          | `DSB_CONTRACTOR_SLOT=3 npm run run:tests -- api --env=staging --spec="tests/api/dsb-shift-lifecycle/external-store-barcode.positive.api.spec.ts"`                                                            |
| Недомашній магазин (штрихкод ECC) — Контрактор 4 (Stage, 5 год, автоочищення)              | `DSB_CONTRACTOR_SLOT=4 SHIFT_DURATION_HOURS=5 SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=staging --spec="tests/api/dsb-shift-lifecycle/external-store-barcode.positive.api.spec.ts" --cleanup` |
| Усі API-тести DSB за тегом                                                                 | `npm run run:tests -- api --env=dev --tag=@dsb_api`                                                                                                                                                          |

### Вибір слоту контрактора (1, 2, 3 або 4)

Вибір контрактора для проходження зміни здійснюється через змінну оточення `DSB_CONTRACTOR_SLOT`:

- `DSB_CONTRACTOR_SLOT=1` (за замовчуванням для `full-shift-flow`) — використовує `DSB_CONTRACTOR_1_PHONE` (`+380770000001`).
- `DSB_CONTRACTOR_SLOT=2` — використовує `DSB_CONTRACTOR_2_PHONE` (`+380770000002`).
- `DSB_CONTRACTOR_SLOT=3` (за замовчуванням для `external-store-barcode`, недомашній магазин) — використовує `DSB_CONTRACTOR_3_PHONE` (`+380991499522`).
- `DSB_CONTRACTOR_SLOT=4` (для `external-store-barcode`, недомашній магазин) — використовує `DSB_CONTRACTOR_4_PHONE` (`+380964481862`).

### Доступні змінні та параметри конфігурації

Ви можете комбінувати такі змінні оточення та прапорці перед командою:

| Параметр                     | Опис                                                        | Значення за замовчуванням         | Приклад                         |
| ---------------------------- | ----------------------------------------------------------- | --------------------------------- | ------------------------------- |
| `DSB_CONTRACTOR_SLOT`        | Вибір контрактора (слот 1 або 2)                            | `1`                               | `DSB_CONTRACTOR_SLOT=2`         |
| `SHIFT_DURATION_HOURS`       | Тривалість зміни в годинах, яка встановлюється в `new_time` | `4`                               | `SHIFT_DURATION_HOURS=5`        |
| `SHIFT_WORK_HOLD_SECONDS`    | Реальне очікування активного статусу `working` перед `stop` | `15`                              | `SHIFT_WORK_HOLD_SECONDS=2`     |
| `SHIFT_START_OFFSET_MINUTES` | Зсув старту зміни від поточного часу (у хвилинах)           | `5`                               | `SHIFT_START_OFFSET_MINUTES=10` |
| `--cleanup`                  | Автоматичне видалення замовлення після успішного тесту      | вимкнено (замовлення залишається) | `--cleanup`                     |
| `--env=<env>`                | Цільове середовище (`dev`, `staging`, `prod`)               | `dev`                             | `--env=dev`                     |

#### Приклади команд із повним набором параметрів

1. **Контрактор 1 — 5 годин відпрацювання, швидкий прогін (2 секунди утримання) та автоочищення замовлення:**

```bash
SHIFT_DURATION_HOURS=5 SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb-shift-lifecycle/full-shift-flow.positive.api.spec.ts" --cleanup
```

2. **Контрактор 2 — 8 годин відпрацювання, зсув старту на 15 хв, без видалення замовлення (для перевірки в адмінці/кабінеті HR):**

```bash
DSB_CONTRACTOR_SLOT=2 SHIFT_DURATION_HOURS=8 SHIFT_START_OFFSET_MINUTES=15 SHIFT_WORK_HOLD_SECONDS=3 npm run run:tests -- api --env=dev --spec="tests/api/dsb-shift-lifecycle/full-shift-flow.positive.api.spec.ts"
```

3. **Контрактор 2 — повний набір з автоочищенням:**

```bash
DSB_CONTRACTOR_SLOT=2 SHIFT_DURATION_HOURS=5 SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb-shift-lifecycle/full-shift-flow.positive.api.spec.ts" --cleanup
```

### Опис тестового покриття

- **`full-shift-flow.positive.api.spec.ts`**:
    - **`[DSB-SHIFT-001]`** — Наскрізний API-флоу життєвого циклу зміни в магазині тенанта DSB без участі CRM-модерації:
        1. Авторизує контрактора вибраного слоту (`DSB_CONTRACTOR_1_PHONE` або `DSB_CONTRACTOR_2_PHONE`) через OTP та перевіряє, що HR і Контрактор належать до одного активного тенанта (`GET /v1/tenants/`).
        2. Перевіряє, що магазин HR має `hr_moderation: false` та `auto_publish: true`, а також перетинає наявні спеціальності контрактора з активним прайсом магазину (`category-prices`), обираючи валідну спеціальність і відповідний погодинний тариф.
        3. HR створює замовлення магазину (`POST /v1/orders/external/`), яке автоматично переходить у статус `active` без необхідності ручної або CRM-модерації.
        4. Контрактор бачить замовлення у відкритому фіді (`GET /v2/orders/order/open/`) і подає заявку (`applied`).
        5. HR підтверджує заявку контрактора (`assigned`).
        6. Контрактор переводить зміну: `start` (`working`) -> утримання `SHIFT_WORK_HOLD_SECONDS` -> `stop` (`completed`) -> `report` (`reported`).
        7. HR виставляє випадкову оцінку від 1 до 5 (`POST /v1/users/contact-person/orders/contractor-shift/{id}/rate/`).
        8. HR остаточно підтверджує зміну у статус `agreed` із передачею `new_time` (наприклад, `05:00:00`), що фіксує 5 годин відпрацювання без потреби чекати 5 годин у реальному часі.
        9. Тест перевіряє розрахунок оплати (`paid_time`, `to_pay`), зміну лічильників профілю контрактора (`completed_shifts_count: +1`, `accepted_offers_count: +1`) та надходження нотифікацій.
        10. Контрактор ніколи не видаляється; створене замовлення видаляється лише за наявності прапорця `--cleanup`.
- **`external-store-barcode.positive.api.spec.ts`**:
    - **`[DSB-SHIFT-002]`** — Наскрізний API-флоу зміни на **недомашньому магазині** через **Location Work Permit** та **Partner ECC сканування штрихкоду**:
        1. Авторизує Контрактора 3 (`+380991499522`) або Контрактора 4 (`+380964481862`), перевіряє, що магазин призначення (`DSB_FORA_DESTINATION_HR_PHONE`) відрізняється від домашнього магазину контрактора та має `external_shift_control: true`.
        2. Фільтрує вакансії виключно з дозволеного списку: `Приймальник товарів`, `Вантажник (денна / нічна зміна)`, `Двірник`.
        3. HR недомашнього магазину створює автопубліковане замовлення → контрактор подається → HR призначає (`assigned`) → автоматично створюється `LocationWorkPermit`.
        4. Partner API (`Authorization: ApiKey ...`) знаходить перміт, переводить `new -> pending -> confirmed` із 13-значним штрихкодом `transfer_code`.
        5. Partner ECC емулює сканування штрихкоду початку зміни (`in_progress` → `working`) та завершення (`completed` → `reported`).
        6. HR виставляє випадкову оцінку (`1..5`) і підтверджує зміну (`agreed`) із `new_time` за плановою тривалістю; контрактор зберігається, ордер видаляється за `--cleanup`.

---

<a id="security"></a>

## API — OWASP Security (`tests/api/security/`)

### Команди запуску

| Тест                                              | Команда                                                                                               |
| :------------------------------------------------ | :---------------------------------------------------------------------------------------------------- |
| Безпека авторизації (401, BFLA, SQLi/XSS fuzzing) | `npm run run:tests -- --env=dev --spec=tests/api/security/auth-security.negative.api.spec.ts`         |
| Безпека реєстрації (OTP bypass, BFLA, fuzzing)    | `npm run run:tests -- --env=dev --spec=tests/api/security/registration-security.negative.api.spec.ts` |
| Усі security-тести                                | `npm run test:api:security`                                                                           |

### Що покриває

- **`auth-security.negative.api.spec.ts`** (`[API-SEC-001]`..`[API-SEC-003]`): блокування анонімного доступу (`401`), BFLA (JWT контрактора не має доступу до CRM), стійкість login/OTP до SQLi/XSS/oversized без `500` і витоку stack trace.
- **`registration-security.negative.api.spec.ts`** (`[API-SEC-004]`..`[API-SEC-006]`): перевірка неможливості обходу OTP при реєстрації, BFLA на CRM-ендпойнтах контракторів, fuzzing-стійкість.

---

<a id="shift-lifecycle"></a>

## API — Shift Lifecycle (`tests/api/shift-lifecycle/`)

### Команди запуску

| Тест                                                                                            | Команда                                                                                                          |
| :---------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------- |
| Повний позитивний цикл зміни (залишити дані в HR)                                               | `npm run run:tests -- --env=dev --spec=tests/api/shift-lifecycle/full-shift-flow.positive.api.spec.ts`           |
| Повний позитивний цикл зміни + автоочистка контрактора й ордера                                 | `npm run run:tests -- --env=dev --cleanup --spec=tests/api/shift-lifecycle/full-shift-flow.positive.api.spec.ts` |
| Базові негативні / FSM / RBAC перевірки (`[API-SHIFT-002]`)                                     | `npm run run:tests -- --env=dev --spec=tests/api/shift-lifecycle/shift-lifecycle.negative.api.spec.ts`           |
| Створення ордера BVA + Cross-Company IDOR (`[API-SHIFT-003..004]`)                              | `npm run run:tests -- --env=dev --spec=tests/api/shift-lifecycle/order-creation.negative.api.spec.ts`            |
| Модерація RBAC + невалідні статуси (`[API-SHIFT-005]`)                                          | `npm run run:tests -- --env=dev --spec=tests/api/shift-lifecycle/moderation.negative.api.spec.ts`                |
| Конкурентність, переповнення слоту та минула зміна (`[API-SHIFT-006..008]`)                     | `npm run run:tests -- --env=dev --spec=tests/api/shift-lifecycle/apply-concurrency.negative.api.spec.ts`         |
| Призначення, `withdraw` після `assign`, `refuse` під час `working` (`[API-SHIFT-009]`)          | `npm run run:tests -- --env=dev --spec=tests/api/shift-lifecycle/assignment.negative.api.spec.ts`                |
| Невалідні переходи зміни + зловживання `add-time` (`[API-SHIFT-010..011]`)                      | `npm run run:tests -- --env=dev --spec=tests/api/shift-lifecycle/shift-transit.negative.api.spec.ts`             |
| Імутабельність після `agreed`, BOLA/IDOR між контракторами, BVA оцінок (`[API-SHIFT-012..013]`) | `npm run run:tests -- --env=dev --spec=tests/api/shift-lifecycle/confirmation-security.negative.api.spec.ts`     |
| Усі API-тести змін (паралельно з `--cleanup`)                                                   | `npm run run:tests -- --env=dev --cleanup --tag=@ds_api,@orders`                                                 |

> Таймінги (`SHIFT_START_OFFSET_MINUTES`, `SHIFT_DURATION_HOURS`, `SHIFT_DAYS_COUNT`, `SHIFT_WORK_HOLD_SECONDS`) налаштовуються централізовано в `config/shiftTestConfig.ts` або через `.env`.

### Що покриває

- **`full-shift-flow.positive.api.spec.ts`** (`[API-SHIFT-001]`): швидкий наскрізний цикл без iPhone (3 реальні спеціалізації контрактора → HR створює вакансію → CRM модерує → відгук → HR підтверджує → старт/15 с/стоп/на перевірку → HR підтверджує `agreed` → аудит сповіщень `contractor_shift_applied`, `shift_needs_approval`, білінгу, лічильників профілю та `--cleanup`).
- **`shift-lifecycle.negative.api.spec.ts`** (`[API-SHIFT-002]`): блокування відгуку на немодероване замовлення (`400`), дубля відгуку (`400`), невалідних FSM-переходів (`start` до `assign`, `agreed` до `report`, `report` до `stop`) та RBAC-викликів контрактором (`403`).
- **`order-creation.negative.api.spec.ts`** (`[API-SHIFT-003]`, `[API-SHIFT-004]`): BVA створення замовлення (минула дата, `amount=0`, від'ємна ставка, не-leaf категорія, порожній `order_time`) та cross-company IDOR (спроба HR створити ордер для чужої компанії).
- **`moderation.negative.api.spec.ts`** (`[API-SHIFT-005]`): блокування самоактивації ордера HR (`403`), невалідного enum статусу та відгуку на `paused`-замовлення.
- **`apply-concurrency.negative.api.spec.ts`** (`[API-SHIFT-006]`..`[API-SHIFT-008]`): паралельний race condition на відгук (`Promise.all`), переповнення 1-місного слоту (`amount=1`), відгук на минулу зміну.
- **`assignment.negative.api.spec.ts`** (`[API-SHIFT-009]`): `withdraw` після `assigned`, `refuse` під час `working`.
- **`shift-transit.negative.api.spec.ts`** (`[API-SHIFT-010]`, `[API-SHIFT-011]`): невалідні переходи `transit` (`pause` з `assigned`, подвійний `start`/`stop`/`report`, `resume` з `working`) та BVA на `add-time`.
- **`confirmation-security.negative.api.spec.ts`** (`[API-SHIFT-012]`, `[API-SHIFT-013]`): імутабельність після `agreed` (подвійний `agreed`, перехід `agreed → compliance`, невалідний рейтинг `-1`/`6`) та BOLA/IDOR між контракторами.

---
