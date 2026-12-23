# #23739 — Перевірка швидких пушів на PROD (#20, #21, #22, #4) без UI-кліків

> **Source of Truth:** Redmine [#23739](https://redmine.eco-n-tech.co.uk/issues/23739) & [#23423](https://redmine.eco-n-tech.co.uk/issues/23423) (таблиця пушів [Google Sheet](https://docs.google.com/spreadsheets/d/1la0I3smM3Updw8rZw7Isc_U2I0A4o26yL7vpsjfzbtQ/edit?usp=sharing))
> **Branch:** `task-23739`
> **Plan Mode:** `FULL`
> **Plan Status:** `READY`

## 1. Requirements Checklist

| Status | Requirement (Source)                                                                                                                                                                                                                                                                                                                  | Dataset ID(s)    | Coverage / Test ID(s)     |
| :----- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------------- | :------------------------ |
| - [ ]  | **R1 — #20 `ASSIGNED_SHIFT` (Trigger):** При `assigned` / `auto_assigned` на замовленні з `is_open: false` (Миколаїв, 1 грн) перевірити, чи приходить реальний FCM-пуш (`Спеціально для вас 🤗` / `Ми підібрали зміну під ваш досвід. Перевірте деталі й не пропустіть!`), точний текст і куди веде клік                              | `D1`, `D2`       | `E2E-PUSH-23739-001`      |
| - [ ]  | **R2 — #21 `FIRST_FINISHED_SHIFT` (Trigger):** Для свіжого контрактора (`completed_shifts_count === 0`) після 1-ї завершеної зміни (`status -> agreed`, Миколаїв, 1 грн) перевірити, чи приходить пуш (`Чудова робота! 👏` / `Ви впоралися з першим завданням...`) і куди веде клік                                                   | `D1`, `D3`       | `E2E-PUSH-23739-002`      |
| - [ ]  | **R3 — #22 `SHIFT_CONFIRMED` (Negative Trigger):** Під час переходу зміни в `agreed` у межах R2 негативно перевірити, що пуш `SHIFT_CONFIRMED` (`Все добре ✅` / `Зміну зараховано...`) не надсилається (немає call site)                                                                                                             | `D1`, `D3`       | `E2E-PUSH-23739-002`      |
| - [ ]  | **R4 — #4 «Документи верифіковано» (Negative Docs Flow):** Виклик `POST /v1/users/contractor/{id}/passport/` + `POST /v1/users/contractor/{id}/passport/verify/` на свіжому контракторі; негативно перевірити, що окремого FCM-пушу немає (на відміну від контрольного #5 `READY_FOR_SIGN_SERVICE_CONTRACT` / `Ваш договір готовий!`) | `D1`, `D4`       | `E2E-PUSH-23739-003`      |
| - [ ]  | **R5 — PROD Hard-Delete Cleanup & Safety:** Усі створені тестові ордери (Миколаїв, 1 грн) та синтетичний контрактор slot 2 мають бути гарантовано видалені після прогону через Django Admin (`ALLOW_PROD_HARD_DELETE=true` з перевіркою `expectedClientId === actualClientId`)                                                        | `D1`, `D2`, `D3` | `E2E-PUSH-23739-001..003` |

> **Поза поточним скоупом (відкладено за рішенням користувача):**
>
> - **#3 `SERVICE_CONTRACT_SIGN_REMINDER`** (`pending SC >= 24h`)
> - **#7 `REACTIVATE_AFTER_CONFIRMED_SHIFT`** (Celery Beat `*/5` + cooldown після `agreed`)

## 2. Dataset & Setup Architecture

- **Option A (Chosen):** Використати API-тригери (`OrdersApi`, `ShiftsApi`, `Passport` endpoints) без UI-кліків + реальний iPhone для перевірки FCM/APNs пушів та deep link.
- **Option B (Rejected):** Чистий API-скрипт без iPhone (не видно факту доставки FCM, тексту й deep link) або ручне клікання в UI.

### Dataset Discovery Analysis

- **Actors & Roles:**
    - **Contractor Slot 2 (`D1`):** свіжий тестовий контрактор на PROD (0 завершених змін, без паспорта), залогінений на реальному iPhone (`iPhone admin`) для реєстрації APNs/FCM device token (`GET /v1/notifications/uids/`).
    - **HR / CRM Manager:** наявні облікові дані з `.env.prod` (`OrdersApi`, `ShiftsApi`).
    - **Django Admin:** наявні облікові дані з `.env.prod` для company-scoped hard-delete (`ALLOW_PROD_HARD_DELETE=true`).
- **Entity Graph & Conditions:**
    - **Order `D2` (Closed / Non-Open):** `city='Миколаїв'`, `hourlyRate='1'`, `is_open=false` (`extraPayloadFields: { is_open: false }`), 1 зміна на сьогодні → `apply` / `assign` → перевірка #20.
    - **Order `D3` (Open / First Finished):** `city='Миколаїв'`, `hourlyRate='1'`, `is_open=true`, 1 зміна на сьогодні → `apply -> assign -> start -> finish -> agreed` → перевірка #21 (positive) та #22 (negative sentinel).
    - **Passport `D4` (Docs Flow):** тестові валідні дані паспорта/ІПН для `D1` → `POST /passport/` → `POST /passport/verify/` → перевірка відсутності FCM для #4 (та порівняння з контрольним #5 `READY_FOR_SIGN_SERVICE_CONTRACT`).
- **Isolation & Reuse Strategy:** Усі сутності `@mutating` зі scope-унікальними маркерами (`AQATEST E2E-PUSH-23739-*`), прив'язані до тестової компанії HR з `.env.prod`. Гарантований teardown через `CleanupRegistry` в `afterEach`/`finally` з `ALLOW_PROD_HARD_DELETE=true`.

### Required Dataset Matrix

| Dataset ID | Actors / Entities              | Exact States, Attributes & Conditions                                                                                               | Covers Req(s)    | Creation Method (API / Fixture)                         | Teardown / Cleanup                                                              |
| :--------- | :----------------------------- | :---------------------------------------------------------------------------------------------------------------------------------- | :--------------- | :------------------------------------------------------ | :------------------------------------------------------------------------------ |
| `D1`       | Fresh Contractor Slot 2        | Clean slot (`deleteByPhoneIfExists` + `createViaCrm`), `completed_shifts_count === 0`, iPhone logged in (`device_token` registered) | `R1`–`R5`        | `ContractorsApi` (API) + iOS login                      | `CleanupRegistry` (`deleteContractor`)                                          |
| `D2`       | Order Closed (Mykolaiv, 1 UAH) | `city='Миколаїв'`, `hourlyRate='1'`, `is_open=false`, `status='active'`, 1 shift assigned                                           | `R1`, `R5`       | `OrdersApi.createVacancyAsHr` (API)                     | `DjangoAdminApi.hardDeleteOrder` (`ALLOW_PROD_HARD_DELETE=true`)                |
| `D3`       | Order Open (Mykolaiv, 1 UAH)   | `city='Миколаїв'`, `hourlyRate='1'`, `is_open=true`, `status='active'`, full shift cycle to `agreed`                                | `R2`, `R3`, `R5` | `OrdersApi.createVacancyAsHr` + `ShiftsApi` (API)       | `DjangoAdminApi.hardDeleteOrder` (`ALLOW_PROD_HARD_DELETE=true`)                |
| `D4`       | Passport Payload (`D1`)        | `passport_type='id_card'` / valid synthetic fields → `verify` triggers Dubidoc                                                      | `R4`             | `POST /v1/users/contractor/{id}/passport/` + `/verify/` | Видаляється разом із `D1` (документ у Dubidoc залишається як тестовий артефакт) |

### Execution Sequence (3-Stage Pipeline)

1. **Stage A — Dataset & Factories:** Додати мінімальний typed helper для passport endpoints (`POST /v1/users/contractor/{id}/passport/` та `/verify/`) і reuse наявних `OrdersApi`, `ShiftsApi`, `NotificationsApi`, `iosPushHelper`, `milestonePushDiagnostics`.
2. **Stage B — API-Level Initial Setup:** Очистити слот 2 → створити `D1` → залогінити `D1` на реальному iPhone → переконатися, що `GET /v1/notifications/uids/` повертає `>= 1` зареєстрований device token → зняти baseline snapshot iOS Notification Center.
3. **Stage C — Test Execution & Cleanup:** Виконати три послідовні API-тригери без UI-кліків (`D2` → #20, `D3` → #21/#22, `D4` → #4), зафіксувати реальні iOS-пуші (скриншоти + `syslog` + deep link), заповнити звіт за результатами й гарантовано виконати `hardDeleteOrder` (`ALLOW_PROD_HARD_DELETE=true`) та `deleteContractor`.

## 3. Implementation Plan

### Goals

- Запустити швидкі тригери пушів **#20, #21, #22, #4** на `PROD` через API (Миколаїв, 1 грн, без UI-кліків).
- Перевірити реальну доставку FCM/APNs пушів на підключеному iPhone (заголовок, текст, факт доставки/недоставки, deep link при тапі).
- Повністю видалити всі створені тестові ордери (`ALLOW_PROD_HARD_DELETE=true`) та тестового контрактора після завершення перевірки.

### Non-Goals

- НЕ тестувати зараз **#3 (`SERVICE_CONTRACT_SIGN_REMINDER`, 24h)** і **#7 (`REACTIVATE_AFTER_CONFIRMED_SHIFT`, Beat \*/5)**.
- НЕ виконувати UI-кліки для створення ордерів, проходження змін чи заповнення документів.
- НЕ змінювати/не видаляти жодні непрофільні (не наші) ордери або контракторів на `PROD`.

### Verified Facts (Evidence Ledger)

| Fact / Contract                                                                                                                   | Verification Source / Command                                    | Status     |
| :-------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------- | :--------- |
| `.env.prod` має `ADMIN_API_URL`, `DJANGO_ADMIN_URL`, `CRM`/`HR` creds, `CONTRACTOR_2` slot                                        | `node` safe key check                                            | `VERIFIED` |
| `iPhone admin (00008101-001955D90291001E)` зараз Offline — користувач підключить перед запуском                                   | `xcrun xctrace list devices`                                     | `VERIFIED` |
| `OrdersApi.createVacancyAsHr()` підтримує `city: 'Миколаїв'`, `hourlyRate: '1'`, `extraPayloadFields: { is_open: false }`         | `read_file shared/api/common/ordersApi.ts`                       | `VERIFIED` |
| `OrdersApi.cleanupOrderAsCrm()` на `prod` підтримує company-scoped hard-delete при `ALLOW_PROD_HARD_DELETE=true`                  | `read_file shared/api/common/ordersApi.ts` & `djangoAdminApi.ts` | `VERIFIED` |
| `POST /v1/users/contractor/{id}/passport/` та `POST /v1/users/contractor/{id}/passport/verify/` існують у DS Swagger              | `npm run api:lookup -- passport --product=ds`                    | `VERIFIED` |
| `GET /v1/notifications/uids/` повертає зареєстровані device tokens; ендпоінту для логів надісланих FCM-пушів немає                | `read_file shared/api/common/notificationsApi.ts` & `api-lookup` | `VERIFIED` |
| `iosPushHelper.ts` та `milestonePushDiagnostics.ts` вже реалізують `snapshotExistingIosPushes`, `waitForAppPush` і syslog capture | `read_file shared/helpers/milestonePushDiagnostics.ts`           | `VERIFIED` |

### Open Questions & Blockers

| Q-ID  | Unknown                                                                                       | Impacts (R / TC) | Where to Verify                                     | Blocker |
| :---- | :-------------------------------------------------------------------------------------------- | :--------------- | :-------------------------------------------------- | :------ |
| `Q-1` | Чи вже підключений `iPhone admin` по USB та розблокований для Appium/XCUITest                 | `R1`–`R4`        | `xcrun xctrace list devices` перед запуском Stage C | `no`    |
| `Q-2` | Чи вистачить прав поточного `HR`/`CRM` на `is_open: false` + `POST /passport/verify/` на PROD | `R1`, `R4`       | Live-проба під час Stage C                          | `no`    |

### Architectural Trade-offs

- **Option A (Chosen):** Використати наявну зв'язку `OrdersApi` + `ShiftsApi` + `NotificationsApi` + `iosPushHelper` і додати один цільовий E2E файл `tests/e2e/ds/milestone-push/push-table-23739.e2e.spec.ts` (`TEST_ENV=prod ALLOW_PROD_HARD_DELETE=true`). Переваги: мінімум нового коду, 100% повторне використання, гарантований `CleanupRegistry`.
- **Option B (Rejected):** Чистий API-скрипт без iPhone. Недолік: неможливо підтвердити доставку FCM, точний текст пуша і deep link, бо бекенд не має ендпоінту історії FCM.
- **Option C (Rejected):** Ручне клікання в CRM/HR UI. Недолік: повільно, зайвий ризик помилок на PROD, невідтворювано.
- **10x Change-Cost & Negative Constraints:** НЕ дублювати логіку створення ордерів, логіну чи syslog — перевикористовувати `shared/api/` і `shared/helpers/`.

### Implementation Tasks

#### T1 (Stage A): Підготовка `Passport` API-хелпера та каталогу кейсів `[parallel]`

- **Files:**
    - Create: `tests/e2e/ds/milestone-push/support/push-table-23739.support.ts`
- [ ] Step 1: Додати typed-методи виклику `POST /v1/users/contractor/{id}/passport/` і `POST /v1/users/contractor/{id}/passport/verify/` + очікувані ключові слова для #20, #21, #22, #4, #5.
- [ ] Step 2: Verify via: `npm run typecheck`

#### T2 (Stage B): Створення `push-table-23739.e2e.spec.ts` (PROD-safe setup + teardown) `[depends: T1]`

- **Files:**
    - Create: `tests/e2e/ds/milestone-push/push-table-23739.e2e.spec.ts`
- **Test IDs & Tags:** `[E2E-PUSH-23739-001]`, `[E2E-PUSH-23739-002]`, `[E2E-PUSH-23739-003]` `@e2e @ds @regression @mutating @orders`
- [ ] Step 1: Реалізувати idempotent setup для `D1` (slot 2) з перевіркою `GET /v1/notifications/uids/` і обов'язковим `CleanupRegistry` (`hardDeleteOrder` + `deleteContractor`).
- [ ] Step 2: Verify via: `npm run typecheck && npm run lint`

#### T3 (Stage C): Виконання на PROD (після підключення iPhone) та звіт `[depends: T2]`

- [ ] Step 1: Перевірити, що `iPhone admin` Online (`xcrun xctrace list devices`).
- [ ] Step 2: Запустити: `TEST_ENV=prod ALLOW_PROD_HARD_DELETE=true npm run run:compact -- npx wdio run config/wdio.e2e.conf.ts --spec tests/e2e/ds/milestone-push/push-table-23739.e2e.spec.ts`
- [ ] Step 3: Перевірити скріншоти/JSON/syslog для #20, #21, #22, #4 (та контрольного #5) і зафіксувати реальний статус та deep link кожного пуша.
- [ ] Step 4: Переконатися по логах, що всі тестові ордери отримали `hard_deleted` і контрактор slot 2 видалений.

### Review Focus (Top Failure Modes)

1. **Забутий hard-delete на PROD:** Якщо `ALLOW_PROD_HARD_DELETE=true` не переданий, `OrdersApi.cleanupOrderAsCrm` зробить лише soft-delete — обов'язково передавати флаг і перевіряти статус `hard_deleted` в логах.
2. **Відсутній FCM-токен на `D1`:** Якщо не залогінитись у застосунок на iPhone перед API-тригерами, `GET /v1/notifications/uids/` буде порожній і пуш не дійде (false negative).
3. **Негативні перевірки #22 і #4 без контрольного сигналу:** #22 перевіряється в парі з #21 (`agreed`), а #4 — у парі з #5 (`READY_FOR_SIGN_SERVICE_CONTRACT`), щоб довести, що доставка FCM загалом працює.
4. **Побічний ефект Dubidoc для #4:** `passport/verify` створює тестовий документ у Dubidoc для синтетичного контрактора `D1` (узгоджено з користувачем).
5. **Офлайн iPhone:** Перед запуском Stage C перевірити `xcrun xctrace list devices`, інакше Appium-сесія впаде.

## 4. Test List

| ID                   | File                           | Tags                                             | Dataset    | Scenario & Assertions                                                                                                                                                                                           | Cleanup                                           |
| :------------------- | :----------------------------- | :----------------------------------------------- | :--------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------ |
| `E2E-PUSH-23739-001` | `push-table-23739.e2e.spec.ts` | `@e2e` `@ds` `@regression` `@mutating` `@orders` | `D1`, `D2` | **#20 `ASSIGNED_SHIFT`**: створити ордер Миколаїв / 1 грн (`is_open=false`), призначити `D1`, перевірити прихід/текст/deep link пушу на iPhone                                                                  | `hardDeleteOrder` (`ALLOW_PROD_HARD_DELETE=true`) |
| `E2E-PUSH-23739-002` | `push-table-23739.e2e.spec.ts` | `@e2e` `@ds` `@regression` `@mutating` `@orders` | `D1`, `D3` | **#21 `FIRST_FINISHED_SHIFT` + #22 `SHIFT_CONFIRMED`**: провести 1-шу зміну `D1` (Миколаїв / 1 грн) повністю по API до `agreed`; перевірити прихід #21 (`Чудова робота! 👏`) і відсутність #22 (`Все добре ✅`) | `hardDeleteOrder` (`ALLOW_PROD_HARD_DELETE=true`) |
| `E2E-PUSH-23739-003` | `push-table-23739.e2e.spec.ts` | `@e2e` `@ds` `@regression` `@mutating` `@orders` | `D1`, `D4` | **#4 «Документи верифіковано»**: `POST /passport/` + `/verify/` на `D1`; перевірити відсутність окремого FCM для #4 (і зафіксувати контрольний #5 `READY_FOR_SIGN_SERVICE_CONTRACT`)                            | `deleteContractor` (`D1`)                         |

## Findings & Discovered Weak Spots

- **Фінальний вердикт (PROD, `TEST_ENV=prod`, Миколаїв / 1 грн, `iPhone admin`, `ALLOW_PROD_HARD_DELETE=true`):**
    - **#20 `ASSIGNED_SHIFT` — ✅ ПРАЦЮЄ** (прийшов за 9 с через `InvitesApi` на `is_open: false`: `Спеціально для вас 🤗` / `Ми підібрали зміну під ваш досвід. Перевірте деталі й не пропустіть!`). Order `0de22b19-8e0d-4c78-97df-19df885dbed2` -> `hard_deleted`.
    - **#21 `FIRST_FINISHED_SHIFT` — ❌ НЕ ПРАЦЮЄ** (`delivered=false`, 0 пушів за 31 с після `agreed` на 1-й зміні, `completed_shifts_count === 1`, device token зареєстрований). Order `7fe0ca1f-6a9c-4e2b-8d77-944810489992` -> `hard_deleted`.
    - **#22 `SHIFT_CONFIRMED` — ❌ НЕ ПРИЙШОВ (очікувано)** — немає call site на бекенді.
    - **#4 «Документи верифіковано» — ❌ ОКРЕМОГО FCM НЕМАЄ (очікувано)** — `uploadDoc` (`201`) -> `passport` (`200`) -> `verify` (`200`) дав лише контрольний **#5 `READY_FOR_SIGN_SERVICE_CONTRACT`** (✅ прийшов за 8 с: `Ваш договір готовий!` / `Залишилось тільки підписати в один дотик прямо із застосунку.`).
    - **#3 `SERVICE_CONTRACT_SIGN_REMINDER`** та **#7 `REACTIVATE_AFTER_CONFIRMED_SHIFT`** — відкладено (вимагають очікування 24h / Celery Beat cooldown).
    - **Примітка по cleanup:** `26ede670-...`, `7fe0ca1f-...`, `0de22b19-...` -> `hard_deleted`; `b5bdbf3f-ad2e-4943-8d93-19536b77a0d0` (з невдалої спроби #2) -> `deleted` (soft-delete fallback через `fetch failed` у Django Admin).
    - Артефакти: `logs/e2e-push-23739-summary.json`, `logs/e2e-push-23739-run3-summary.json`, `logs/e2e-push-23739-telemetry.json`.
