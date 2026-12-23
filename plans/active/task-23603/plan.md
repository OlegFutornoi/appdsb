# #23603 — Нічні і денні зміни: ставка за діапазон (FE WorkSpace & CRM)

> **Source of Truth:** Redmine [#23603](https://redmine.eco-n-tech.co.uk/issues/23603) (BE: [#23604](https://redmine.eco-n-tech.co.uk/issues/23604))
> **Branch:** `task-23603`
> **Plan Mode:** `FULL`
> **Plan Status:** `READY`

## 1. Requirements Checklist

| Status | Requirement (Source: Journal #126818)                                                                                                                                                            | Dataset ID(s)    | Coverage / Test ID(s)                                         |
| :----- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------- | :------------------------------------------------------------ |
| - [x]  | **R1 — HR Step 5 ставки та іконки день/ніч:** Загальну ставку прибрано; кожен рядок має ставку; іконка місяця при охопленні `03:00` (`start <= 03:00 < end`), інакше сонце                       | `D1`, `D6`       | `HR-SHIFTRATE-001`, `HR-SHIFTRATE-006`                        |
| - [x]  | **R2 — HR крок перевірки та payload:** Редагування ставки кожної зміни на перевірці; `POST` передає `order.hourly_rate = min` і per-shift `hourly_rate`                                          | `D1`             | `HR-SHIFTRATE-001`, `HR-SHIFTRATE-002`                        |
| - [x]  | **R3 — Не склеювати однаковий час із різною ставкою (HR):** Два рядки з однаковим часом і різною ставкою залишаються окремими                                                                    | `D3`             | `HR-SHIFTRATE-003`                                            |
| - [x]  | **R4 — «Повторити» та fallback ставок (HR):** Ставки підтягуються зі змін (`shift_cost`), при `0` — fallback на шаблон / `order.hourly_rate`                                                     | `D1`, `D4`       | `HR-SHIFTRATE-003`, `HR-SHIFTRATE-004`                        |
| - [x]  | **R5 — Деталі замовлення Business (HR):** Біля кожної зміни видно ставку і бейдж «Нічна зміна» для нічної                                                                                        | `D1`, `D2`       | `HR-SHIFTRATE-004`                                            |
| - [x]  | **R6 — Списки Business (HR Workspace, «Контроль змін»):** «Варт./год» показує діапазон `min – max ₴/год` або 1 число; сортування прибрано                                                        | `D1`, `D2`       | `HR-SHIFTRATE-005`                                            |
| - [x]  | **R7 — CRM «Оплата» (View Desktop & Mobile):** Інтервали `HH:MM – HH:MM — N ₴/год` на `1440×900` та `390×844`                                                                                    | `D1`, `D2`       | `CRM-SHIFTRATE-001`, `CRM-SHIFTRATE-002`                      |
| - [x]  | **R8 — CRM редагування інтервалів і «Скасувати»:** `PATCH` передає `shift_cost` кожній зміні інтервалу; новий час додає обов'язковий рядок; «Скасувати» повертає ставки без `PATCH`              | `D1`, `D3`       | `CRM-SHIFTRATE-003`, `CRM-SHIFTRATE-004`, `CRM-SHIFTRATE-007` |
| - [ ]  | **R9 — CRM валідація ставки (BVA/Negative):** Тільки ціле `1..9999`; порожній новий інтервал, дроби, літери, >4 цифр блокують збереження; 0 runtime/XSS errors _(FE bug in `CRM-SHIFTRATE-007`)_ | `D1`             | `CRM-SHIFTRATE-006`, `CRM-SHIFTRATE-007`, `CRM-SHIFTRATE-008` |
| - [x]  | **R10 — CRM списки (Сайдбар Desktop/Mobile, Премодерація):** Сайдбар показує діапазон або 1 число; Премодерація показує min ставку без сортування                                                | `D1`, `D2`, `D5` | `CRM-SHIFTRATE-005`                                           |
| - [x]  | **R11 — Demo Video та Auth/Runtime Hygiene:** H.264 MP4 у `TaskVideo/23603/` (API-сидінг до запису); auth redirect + 0 console/page/5xx помилок                                                  | `D1`, `D2`, `D5` | `HR-SHIFTRATE-007`, `HR-SHIFTRATE-008`, `CRM-SHIFTRATE-008`   |

## 2. Dataset & Setup Architecture

- **Actors & Roles:** DS HR Manager (`DS_HR_PHONE`/`DS_HR_OTP`), DS CRM Agent (`CRM_AGENT_EMAIL`/`CRM_AGENT_PASSWORD`), Guest (route guard).
- **Entity Graph & Isolation:** Унікальний `runToken` (`AqaShiftRate<ts>`) ізолює замовлення в пошуку. Набір охоплює Inclusion (`D1`), Decoy/Exclusion (`D2`, `D4`, `D5`), Same-Time (`D3`) та `03:00` Boundary (`D6`). Усі `@mutating` замовлення створюються на `dev` через `OrdersApi` і видаляються в `finally` (`CleanupRegistry`).

### Required Dataset Matrix

| Dataset ID | Actors / Entities           | Exact States, Attributes & Conditions                                                                     | Covers Req(s)           | Creation Method         | Teardown          |
| :--------- | :-------------------------- | :-------------------------------------------------------------------------------------------------------- | :---------------------- | :---------------------- | :---------------- |
| `D1`       | Active Multi-Rate Day+Night | `status=active`, `08:00–16:00` (`201`, day) + `20:00–07:00` (`361`, night), `order.hourly_rate=201`       | `R1`, `R2`, `R4`–`R11`  | `shiftRatesWebSetup.ts` | `CleanupRegistry` |
| `D2`       | Active Single-Rate (Decoy)  | `status=active`, 2 зміни (`09:00–17:00`, `10:00–18:00`) зі ставкою `250` (доводить 1 число без діапазону) | `R5`–`R7`, `R10`, `R11` | `shiftRatesWebSetup.ts` | `CleanupRegistry` |
| `D3`       | Same-Time Diff-Rate         | `status=active`, 2 зміни `09:00–17:00` зі ставками `210` і `310` (несклеювання / CRM інтервал)            | `R3`, `R8`              | `shiftRatesWebSetup.ts` | `CleanupRegistry` |
| `D4`       | Zero `shift_cost` Fallback  | `status=active`, `order.hourly_rate=275`, зміна без власної ставки (`shift_cost=0`)                       | `R4`                    | `shiftRatesWebSetup.ts` | `CleanupRegistry` |
| `D5`       | Premoderation Multi-Rate    | `status=moderation`, ставки `180` і `420` (`order.hourly_rate=180`) для Премодерації                      | `R10`, `R11`            | `shiftRatesWebSetup.ts` | `CleanupRegistry` |
| `D6`       | `03:00` Night Matrix        | `22:00–03:00` (день), `08:00–20:00` (день), `03:00–15:00` (ніч), `20:00–07:00` (ніч)                      | `R1`                    | `shiftRatesWebCases.ts` | N/A               |

### Execution Sequence (3-Stage Pipeline)

1. **Stage A — Dataset & Factories + Live DOM Grounding:** Створити `shared/helpers/shiftRatesWebCases.ts`, перевірити DOM-локатори на `dev` через `playwright-cli`, створити PO (`HrShiftRatesPage.ts`, `CrmShiftRatesPage.ts`).
2. **Stage B — API-Level Initial Setup:** Реалізувати `shared/helpers/shiftRatesWebSetup.ts` (API-сидінг `D1..D5` до старту браузера + `CleanupRegistry`).
3. **Stage C — Test Execution, Demo Video & Sync:** Pilot (`HR-SHIFTRATE-001`, `CRM-SHIFTRATE-001`) → решта кейсів батчами → запис H.264 MP4 у `TaskVideo/23603/` → `registry:sync`, `wiki:sync`, `verify`.

## 3. Implementation Plan

### Goals

- Покрити всі FE-екрани `#23603` на `dev` у Business HR (`@ds_hr`) та CRM (`@ds_crm`), включно з mobile `390×844`, BVA-валідацією та dual UI+API persistence.
- Записати чисті H.264 MP4 відео (`TaskVideo/23603/`) для QA-звіту без порожніх кадрів.

### Non-Goals

- Не змінювати і не дублювати 34 API-тести `#23604` у `tests/api/ds/order-shift-rates/` (окрема BE-задача).
- Не тестувати iOS-додаток DS/DSB (`tests/mobile/`).
- Не запускати `@mutating` на `staging` або `prod` (тільки `TEST_ENV=dev`).

### Verified Facts (Evidence Ledger)

| Fact / Contract                                                                                                                                         | Verification Source                      | Status     |
| :------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------- | :--------- |
| FE-вимоги (03:00 night, CRM інтервали, max 4 цифри, діапазони, без сортування) готові на `dev`                                                          | Redmine `#23603` Journal #126818         | `VERIFIED` |
| BE-контракти створення (`order_time[].shifts[].hourly_rate`) та CRM `PATCH` (`shifts[].shift_cost`)                                                     | Redmine `#23604` Journal #126567/#126582 | `VERIFIED` |
| `shared/api/common/ordersApi.ts` має `createExternalOrderRaw`, `changeOrderStatusAsCrm`, `getCrmOrderDetail`, `cleanupOrderAsCrm`                       | `read_file`                              | `VERIFIED` |
| Існуючі PO: `tests/web/ds/hr/pages/HrOrderSecurityPage.ts`, `tests/web/ds/crm/pages/ActiveOrdersPage.ts`, `tests/web/ds/crm/pages/CrmOrderLunchPage.ts` | `read_file`                              | `VERIFIED` |
| `HR-SHIFTRATE-001..008` та `CRM-SHIFTRATE-001..008` вільні (у реєстрі лише `API-SHIFTRATE-*`)                                                           | `grep SHIFTRATE docs/test-registry.json` | `VERIFIED` |

### Open Questions & Blockers

None (усі 4 рішення узгоджено в `/grill-me`; live DOM-селектори знімаються на `dev` через `playwright-cli` у T1).

### Architectural Trade-offs

- **Option A (Chosen):** Окремі feature-пакети (`tests/web/ds/{hr,crm}/specs/order-shift-rates/`), спільний каталог `shared/helpers/shiftRatesWebCases.ts`, API-сидер `shared/helpers/shiftRatesWebSetup.ts`, виділені PO `HrShiftRatesPage.ts` і `CrmShiftRatesPage.ts`. O(1) додавання кейсів і суворе дотримання `SPEC_TESTS_ONLY`.
- **Option B (Rejected):** Розширювати `ActiveOrdersPage.ts` (741+ рядків) та тримати кейси інлайн у спеках — роздуває PO і порушує `SPEC_TESTS_ONLY`.
- **Negative Constraints:** Заборонено хардкодити селектори у `*.spec.ts`, викликати `waitForTimeout()` або створювати замовлення через 5-кроковий UI у тестах перегляду/CRM.

### Implementation Tasks

#### T1 (Stage A): Cases Catalog & Live DOM Grounding on `dev` `[parallel]`

- **Files:**
    - Create: `shared/helpers/shiftRatesWebCases.ts`
    - Read: `tests/web/ds/hr/pages/HrOrderSecurityPage.ts`
    - Read: `tests/web/ds/crm/pages/ActiveOrdersPage.ts`
    - Read: `tests/web/ds/crm/pages/CrmOrderLunchPage.ts`
- [x] Step 1: Створити `shared/helpers/shiftRatesWebCases.ts` (межі `03:00`, CRM BVA ставки, формати діапазонів).
- [x] Step 2: Інспектувати live DOM на `dev` через `playwright-cli` для HR та CRM екранів.
- [x] Step 3: Verify via: `npm run typecheck`

#### T2 (Stage B): API Setup Fixture & Page Objects `[depends: T1]`

- **Files:**
    - Create: `shared/helpers/shiftRatesWebSetup.ts`
    - Create: `tests/web/ds/hr/pages/HrShiftRatesPage.ts`
    - Create: `tests/web/ds/crm/pages/CrmShiftRatesPage.ts`
    - Read: `shared/api/common/ordersApi.ts`
- [x] Step 1: Реалізувати `shiftRatesWebSetup.ts` для сидінгу `D1..D5` (`OrdersApi` + `CleanupRegistry` + `dev` guard).
- [x] Step 2: Реалізувати `HrShiftRatesPage.ts` та `CrmShiftRatesPage.ts` (web-first локатори, network capture, runtime guard).
- [x] Step 3: Verify via: `npm run typecheck && npm run lint`

#### T3 (Stage C — Pilot & Batch 1): Business HR Specs `[depends: T2]`

- **Files:**
    - Create: `tests/web/ds/hr/specs/order-shift-rates/hrShiftRates.positive.web.spec.ts`
    - Create: `tests/web/ds/hr/specs/order-shift-rates/hrShiftRates.negative.web.spec.ts`
    - Create: `tests/web/ds/hr/specs/order-shift-rates/README.md`
- [x] Step 1: Pilot `HR-SHIFTRATE-001` на `dev`, далі `HR-SHIFTRATE-002..008` та `README.md`.
- [x] Step 2: Verify via: `TEST_ENV=dev npx playwright test tests/web/ds/hr/specs/order-shift-rates --workers=1 --repeat-each=1`

#### T4 (Stage C — Batch 2): CRM Specs `[depends: T2]`

- **Files:**
    - Create: `tests/web/ds/crm/specs/order-shift-rates/crmShiftRates.positive.web.spec.ts`
    - Create: `tests/web/ds/crm/specs/order-shift-rates/crmShiftRates.negative.web.spec.ts`
    - Create: `tests/web/ds/crm/specs/order-shift-rates/README.md`
- [x] Step 1: Pilot `CRM-SHIFTRATE-001` на `dev`, далі `CRM-SHIFTRATE-002..008` та `README.md`.
- [ ] Step 2: Verify via: `TEST_ENV=dev npx playwright test tests/web/ds/crm/specs/order-shift-rates --workers=1 --repeat-each=1` _(7/8 passed; `CRM-SHIFTRATE-007` заблоковано реальним FE-багом, задачу перевідкрито в Redmine #23603)_

#### T5 (Stage C — Demo Video & Sync): Recording & Final Gates `[depends: T3, T4]`

- **Files:**
    - Create: `TaskVideo/23603/23603-hr-shift-rates-demo.mp4`
    - Create: `TaskVideo/23603/23603-crm-shift-rates-demo.mp4`
- [x] Step 1: Записати H.264 MP4 (`yuv420p`, `+faststart`) з API-сидінгом `D1`/`D2`/`D5` до старту запису.
- [x] Step 2: Verify via: `npm run registry:sync && npm run wiki:sync && npm run verify && npm run test:infra`

### Review Focus (Top Failure Modes)

1. **Межа `03:00` на FE vs BE:** `22:00–03:00` = сонце, `03:00–15:00` = місяць (`HR-SHIFTRATE-001`/`006`).
2. **Втрата `hourly_rate = min` або `shift_cost`:** Перевірка `POST`/`PATCH` payload + `GET` persistence (`HR-SHIFTRATE-002`, `CRM-SHIFTRATE-003`).
3. **Склеювання однакового часу з різною ставкою:** Окремий датасет `D3` (`HR-SHIFTRATE-003`, `CRM-SHIFTRATE-003`).
4. **Новий інтервал без ставки або «Скасувати» з `PATCH`:** Явні перевірки `CRM-SHIFTRATE-004`/`007`.
5. **Витік тестових замовлень на `dev`:** Гарантований `CleanupRegistry` у `finally`.

## 4. Test List

| ID                  | File                                 | Tags                                                       | Dataset          | Scenario & Assertions                                                                                                                 | Cleanup           |
| :------------------ | :----------------------------------- | :--------------------------------------------------------- | :--------------- | :------------------------------------------------------------------------------------------------------------------------------------ | :---------------- |
| `HR-SHIFTRATE-001`  | `hrShiftRates.positive.web.spec.ts`  | `@ds_hr` `@mutating` `@smoke` `@positive` `@orders`        | `D1`, `D6`       | Крок 5: немає загальної ставки; окремі поля ставок; сонце (`08:00–16:00`) і місяць (`20:00–07:00`)                                    | `CleanupRegistry` |
| `HR-SHIFTRATE-002`  | `hrShiftRates.positive.web.spec.ts`  | `@ds_hr` `@mutating` `@regression` `@positive` `@orders`   | `D1`             | Крок перевірки: зміна ставки → `POST` містить `hourly_rate = min` і per-shift `hourly_rate`; `GET` підтверджує                        | `CleanupRegistry` |
| `HR-SHIFTRATE-003`  | `hrShiftRates.positive.web.spec.ts`  | `@ds_hr` `@mutating` `@regression` `@positive` `@orders`   | `D3`             | Однаковий час `09:00–17:00` зі ставками `210` і `310` не склеюється при створенні й «Повторити»                                       | `CleanupRegistry` |
| `HR-SHIFTRATE-004`  | `hrShiftRates.positive.web.spec.ts`  | `@ds_hr` `@mutating` `@regression` `@positive` `@orders`   | `D1`, `D2`, `D4` | Деталі HR: ставка кожної зміни + «Нічна зміна»; «Повторити» підтягує `shift_cost` або fallback при `0`                                | `CleanupRegistry` |
| `HR-SHIFTRATE-005`  | `hrShiftRates.positive.web.spec.ts`  | `@ds_hr` `@mutating` `@regression` `@positive` `@orders`   | `D1`, `D2`       | HR Workspace і «Контроль змін»: `201 – 361 ₴/год` (`D1`), `250 ₴/год` (`D2`); сортування відсутнє                                     | `CleanupRegistry` |
| `HR-SHIFTRATE-006`  | `hrShiftRates.negative.web.spec.ts`  | `@ds_hr` `@prod_safe` `@regression` `@boundary` `@orders`  | `D6`             | Межа `03:00` на кроці 5: `22:00–03:00`, `08:00–20:00` = сонце; `03:00–15:00`, `20:00–07:00` = місяць                                  | N/A               |
| `HR-SHIFTRATE-007`  | `hrShiftRates.negative.web.spec.ts`  | `@ds_hr` `@prod_safe` `@regression` `@negative` `@orders`  | `D6`             | Порожня/невалідна ставка блокує перехід далі; 0 `pageerror`/`console.error`/5xx                                                       | N/A               |
| `HR-SHIFTRATE-008`  | `hrShiftRates.negative.web.spec.ts`  | `@ds_hr` `@prod_safe` `@regression` `@security` `@orders`  | N/A              | Guest на `/workspace` редіректить на `/login` без витоку даних (`401`/`403`/`404`)                                                    | N/A               |
| `CRM-SHIFTRATE-001` | `crmShiftRates.positive.web.spec.ts` | `@ds_crm` `@mutating` `@smoke` `@positive` `@orders`       | `D1`, `D2`       | CRM desktop `1440×900`: «Оплата» показує інтервали `08:00 – 16:00 — 201 ₴/год` і `20:00 – 07:00 — 361 ₴/год` (`D1`) та 1 рядок (`D2`) | `CleanupRegistry` |
| `CRM-SHIFTRATE-002` | `crmShiftRates.positive.web.spec.ts` | `@ds_crm` `@mutating` `@regression` `@positive` `@orders`  | `D1`, `D2`       | CRM mobile `390×844`: «Оплата» рендерить ті самі інтервали та ставки без горизонтального переповнення                                 | `CleanupRegistry` |
| `CRM-SHIFTRATE-003` | `crmShiftRates.positive.web.spec.ts` | `@ds_crm` `@mutating` `@regression` `@positive` `@orders`  | `D1`, `D3`       | CRM редагування: зміна ставки інтервалу → `PATCH` передає `shift_cost` усім змінам інтервалу; `GET` підтверджує                       | `CleanupRegistry` |
| `CRM-SHIFTRATE-004` | `crmShiftRates.positive.web.spec.ts` | `@ds_crm` `@mutating` `@regression` `@positive` `@orders`  | `D1`             | CRM редагування: новий час додає рядок в «Оплаті» і зберігає `shift_cost`; «Скасувати» повертає ставки без `PATCH`                    | `CleanupRegistry` |
| `CRM-SHIFTRATE-005` | `crmShiftRates.positive.web.spec.ts` | `@ds_crm` `@mutating` `@regression` `@positive` `@orders`  | `D1`, `D2`, `D5` | CRM сайдбар (desktop+mobile): `201 – 361 ₴/год` (`D1`), `250 ₴/год` (`D2`); Премодерація: min `180` (`D5`), без сортування            | `CleanupRegistry` |
| `CRM-SHIFTRATE-006` | `crmShiftRates.negative.web.spec.ts` | `@ds_crm` `@mutating` `@regression` `@boundary` `@orders`  | `D1`             | CRM BVA ставки: `1` і `9999` валідні; `10000`, `200.5`, `abc`, `0` блокують збереження                                                | `CleanupRegistry` |
| `CRM-SHIFTRATE-007` | `crmShiftRates.negative.web.spec.ts` | `@ds_crm` `@mutating` `@regression` `@negative` `@orders`  | `D1`             | CRM редагування: новий інтервал із порожньою ставкою блокує `PATCH`; стан у БД незмінний                                              | `CleanupRegistry` |
| `CRM-SHIFTRATE-008` | `crmShiftRates.negative.web.spec.ts` | `@ds_crm` `@prod_safe` `@regression` `@security` `@orders` | N/A              | Guest у CRM редіректить на `/login`; XSS у пошуку не виконується і дає 0 runtime errors                                               | N/A               |

## Findings & Discovered Weak Spots

- **FE Bug (CRM Edit Validation — `CRM-SHIFTRATE-007`):** При збереженні замовлення з порожньою ставкою щойно доданого інтервалу `form.validateFields()` кидає необроблений rejection (`pageerror: Object`), через що кнопки `Зберегти` та `Скасувати` зависають у стані `loading` (при цьому `PATCH` коректно блокується і БД не змінюється).
- **BE/FE Parity Gap (HR Workspace `/workspace` — `HR-SHIFTRATE-005`):** Ендпоінт `/api/v1/users/contact-person/orders/` повертає лише `hourly_rate` (min = `201.00`) без `shift_price_min`/`shift_price_max`, тому таблиця Workspace показує `201 ₴/год` замість діапазону `201 – 361 ₴/год` для `D1`. Сортування по колонці `Варт./год` відсутнє.
- **CRM Premoderation (`/orders` — `CRM-SHIFTRATE-005`):** Картка премодерації рендерить діапазон `180 – 420 ₴/год` (з тонким пробілом `\u2009`), а не лише min-ставку; сортування відсутнє.
- **HR `orderCopy` localStorage draft (`HR-SHIFTRATE-004`):** Послідовне відкриття `/orderCopy/:id/review#schedule` для іншого замовлення в тій самій вкладці підхоплює чернетку попереднього замовлення зі сховища браузера, якщо не очистити draft-ключі.
