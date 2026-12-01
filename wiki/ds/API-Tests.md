# API Tests (Backend Contracts, Lifecycle & Security)

> Auto-generated from `tests/api/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Швидкі headless API-тести на Playwright + Zod v4. Не потребують iPhone.

## Зміст

- [`analytics`](#analytics)
- [`auth`](#auth)
- [`contractors`](#contractors)
- [`dashboard`](#dashboard)
- [`infra`](#infra)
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

<a id="dashboard"></a>

## DSB Dashboard Part 3 API Tests (`#23505` / `#23504`)

### Run Commands

| Scenario / Suite                 | Command                                                                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Full Dashboard API suite (`dev`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dashboard`                                |
| Positive smoke & exports (`dev`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dashboard/dashboard.positive.api.spec.ts` |
| Negative & RBAC security (`dev`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dashboard/dashboard.negative.api.spec.ts` |
| Via unified runner (`dev` smoke) | `npm run run:tests -- api --env=dev --tag=@dsb_crm_api,@smoke`                                                                             |

### Coverage Summary

- **`dashboard.positive.api.spec.ts`** (`[DSB-DASH-001..007]`, `@prod_safe`; `@smoke` on `001`–`002`):
    - `[DSB-DASH-001]` Verifies `losses.segments` has exact 4 keys (`no_apply`, `pending`, `noshow`, `cancelled`) without `worked`, while `funnel`/`kpis`/`quality` retain `worked`, `with_confirmed >= with_worked`, and `#23494` funnel legends.
    - `[DSB-DASH-002]` Verifies descending ranking on `locations/` (created shifts DESC), `people/` (`by_location`, `by_category`), and paginated `people/locations/` + `people/categories/` (`installed/total` DESC).
    - `[DSB-DASH-003..006]` Validates all 4 XLSX exports (`people/locations/export/`, `people/categories/export/`, `people/staff/export/`, `outcomes/export/`): `POST` & `GET` support, MIME/filename, sheet name, header layout, numeric `0.00%` percentage format, full dataset ignoring `limit=1`, `—` empty-cell placeholders, text-stored `+380...` phone cells, FSM `Статус` codes, and `client[]`/`search`/`ordering` filters.
    - `[DSB-DASH-007]` Verifies unknown `client` UUIDs are safely ignored.
- **`dashboard.negative.api.spec.ts`** (`[DSB-DASH-008..010]`, `@mutating`, `@security`):
    - `[DSB-DASH-008]` Unauthenticated `401` + zero info leak across all 10 dashboard & export routes.
    - `[DSB-DASH-009]` Non-CRM RBAC (`HR`, `Contractor`) blocked with `403` + zero info leak across all 10 routes (CRM Agent has dashboard read access by design; `/billing` restriction is verified in `tests/api/billing/`).
    - `[DSB-DASH-010]` Malformed and reversed date ranges return `400`/`422` without info leaks.

---

<a id="infra"></a>

## API — Infra (`tests/api/infra/`)

### Команди запуску

| Тест                                                                 | Команда                                                                                 |
| :------------------------------------------------------------------- | :-------------------------------------------------------------------------------------- |
| Усі infra-тести (slot lease + zero-trust guardrails)                 | `npm run test:infra`                                                                    |
| Slot lease (ексклюзивність, stale, незалежність)                     | `npm run run:tests -- --env=dev --spec=tests/api/infra/slot-lease.positive.api.spec.ts` |
| Guardrails (Zod `{}`, захист Contractor 1, CLI fail-fast, AST audit) | `npm run run:tests -- --env=dev --spec=tests/api/infra/guardrails.positive.api.spec.ts` |
| Prod-safe smoke                                                      | `npm run run:tests -- --env=prod --tag=@ds_api,@smoke`                                  |

### Що покриває

- **`slot-lease.positive.api.spec.ts`** (`[API-INFRA-001..003]`): `acquireSlotLease` — взаємне виключення, перехоплення «мертвих» lease, незалежність різних слотів. Не звертається до бекенду.
- **`guardrails.positive.api.spec.ts`** (`[API-INFRA-004..007]`): механічні тести-інваріанти — перевіряють, що всі критичні Zod-схеми відхиляють `{}`, `deleteByPhoneIfExists` блокує `DS_CONTRACTOR_PHONE` і короткі номери, CLI-скрипти падають на `prod`/одруках, `maskSensitive` чистить рядки й URL, а `scripts/audit-tests.mjs` реально ловить навмисно «підкручений» тест.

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
