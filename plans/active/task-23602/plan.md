# #23602 — Обідня перерва в замовленнях DS Business і CRM

> **Source of Truth:** Redmine [#23602 FE](https://redmine.eco-n-tech.co.uk/issues/23602), [#23601 BE](https://redmine.eco-n-tech.co.uk/issues/23601)
> **Branch:** `task-23602`
> **Plan Mode:** `FULL`
> **Plan Status:** `DRAFT`
> **Target Environment:** `dev` (підтверджено користувачем)

## 1. Requirements Checklist

| Status | Requirement                                                                                                                                                                                       | Dataset      | Test IDs                                                                                                               |
| :----- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :----------- | :--------------------------------------------------------------------------------------------------------------------- |
| - [ ]  | **R1** Блок «Обідня перерва» після останнього інтервалу на кроці «Графік», обраний стан на кроці перевірки (#126763).                                                                             | D1–D3        | HR-LUNCH-001, HR-LUNCH-002, HR-LUNCH-003                                                                               |
| - [ ]  | **R2** Необов’язкова тривалість 5–90 хв, крок 5. Список на десктопі, барабан на мобільному (#126763).                                                                                             | D1, D3, D4   | HR-LUNCH-001, HR-LUNCH-003, HR-LUNCH-004                                                                               |
| - [ ]  | **R3** Типово оплачується. POST/PATCH зберігають хвилини й прапорець, без перерви передають `null/false`, без ставки (#126750, #126763).                                                          | D1–D3        | HR-LUNCH-001, HR-LUNCH-002, HR-LUNCH-003, CRM-LUNCH-001, CRM-LUNCH-002, API-LUNCH-001, API-LUNCH-002, API-LUNCH-004    |
| - [ ]  | **R4** CRM «Оплата» підставляє збережені значення та зберігає редагування режиму, хвилин і очищення (#126763).                                                                                    | D1–D3        | CRM-LUNCH-001, CRM-LUNCH-002                                                                                           |
| - [ ]  | **R5** Business і CRM на обох viewport показують хвилини та режим або «—» (#126763).                                                                                                              | D1–D3        | HR-LUNCH-005, CRM-LUNCH-003                                                                                            |
| - [ ]  | **R6** Business «Повторити» переносить параметри обіду (#126763).                                                                                                                                 | D1–D3, D6    | HR-LUNCH-006                                                                                                           |
| - [ ]  | **R7** BE регресія. Однакові обіди допускають автоактивацію, відмінні ведуть на модерацію. Підтвердити збереження в деталях, CRM clone і серверну валідацію (#125824, #125931, #126750, OpenAPI). | D1–D3, D5–D7 | API-LUNCH-001, API-LUNCH-002, API-LUNCH-003, API-LUNCH-004, API-LUNCH-005, API-LUNCH-006, API-LUNCH-010, API-LUNCH-012 |
| - [ ]  | **R8** Вплив на `shifts[].shift_cost` потребує звірки #125823 із #126750/#126763.                                                                                                                 | D7           | API-LUNCH-007 (після Q4)                                                                                               |

## 2. Dataset & Setup Architecture

- API setup і окремі UI сценарії дають незалежні результати.
- Один E2E ланцюг створює залежність від попередніх кроків.

### Dataset Discovery Analysis

- HR компанії AQATEST і CRM Agent працюють із тими самими замовленнями. Схожа назва, інший ID і маркер у D2.
- Компанія → категорія/адреса → замовлення → зміна 4 години, ставка 200. Для R1 два інтервали. Дати в `Europe/Kyiv`.
- Окремі ID, маркери й графік на тест. Мутації тільки dev/staging.

### Required Dataset Matrix

| ID  | Actors / Entities                | Exact States, Attributes & Conditions                        | Requirements | Creation Method                           | Teardown         |
| :-- | :------------------------------- | :----------------------------------------------------------- | :----------- | :---------------------------------------- | :--------------- |
| D1  | HR, CRM, A1                      | `30/true`, включення                                         | R1–R7        | UI для створення, API для інших сценаріїв | CleanupRegistry  |
| D2  | HR, CRM, A2                      | `45/false`, схожа назва A1, інший ID                         | R1, R3–R7    | UI для створення, API для інших сценаріїв | CleanupRegistry  |
| D3  | HR, CRM, A3                      | `null/false`, без обіду                                      | R1–R7        | UI для створення, API для інших сценаріїв | CleanupRegistry  |
| D4  | HR, mobile Web                   | 390×844, touch, `5,10,…,90`                                  | R2           | Browser context                           | Закрити контекст |
| D5  | HR, API замовлення               | 0/32767; окремо −1/32768, дробове число, невалідний boolean  | R7           | POST/PATCH, знімок до PATCH               | CleanupRegistry  |
| D6  | HR і CRM, джерело та копія       | A1/A2/A3 для Business, A1 для CRM API                        | R6, R7       | Джерело API, дія UI або clone API         | CleanupRegistry  |
| D7  | HR, CRM, базові й похідні записи | `active` база, ідентичний контроль, однофакторні відмінності | R7, R8       | API, активація бази CRM API               | CleanupRegistry  |

### Execution Sequence (3-Stage Pipeline)

1. **Stage A — Dataset & Factories.** Два поля, каталог станів і меж.
2. **Stage B — API-Level Initial Setup.** Сесії, довідники й записи через API. Реєстрація ID.
3. **Stage C — Test Execution.** Пілот, UI + payload + GET, `pollUntil()`, cleanup у `finally`.

## 3. Implementation Plan

### Goals

- Перевірити UI і API замовлення за рішенням V25.

### Non-Goals

- Нативні DS/DSB, Telegram, пошук і фільтри, продуктовий код, проведення виплат. Mobile viewport належить до Web.

### Verified Facts (Evidence Ledger)

| Fact                                                                                                                                                                                                                                                                      | Verification Source                                                                                        | Status                  |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------- | :---------------------- |
| 8 журналів FE, 17 BE. FE без вкладень і чекліста. #126763 і #126750 оновлюють початковий текст про п’ятий крок, три опції й окрему ставку.                                                                                                                                | Redmine REST                                                                                               | VERIFIED                |
| Dev Swagger HTTP 200. `OrderCreate`, `OrderUpdate`, `OrderHR`, `Order`: `is_lunch_paid: boolean`, `lunch_duration: integer\|null` 0..32767, без `lunch_rate`. POST `/v1/orders/external/` 201; PATCH і GET `/v1/orders/external/{id}/`, GET `/v1/orders/order/{id}/` 200. | `DS_SWAGGER_URL` з `TEST_ENV=dev`. `npm run api:lookup -- orders/external --product=ds` показує старий кеш | VERIFIED (OpenAPI)      |
| Підтверджено методи `OrdersApi` для запису, деталей, CRM clone і cleanup.                                                                                                                                                                                                 | `shared/api/common/ordersApi.ts`, CRM `order-clone` spec                                                   | VERIFIED (repo для CRM) |
| HR вхід і майстер доступні, текст блока присутній у DOM приховано. CRM вхід і непорожній список доступні.                                                                                                                                                                 | Dev Playwright, запис замовлень заблоковано                                                                | VERIFIED (dev)          |
| Схема, API suite і README містять старі оракули ставки. Нові HR/CRM ID вільні.                                                                                                                                                                                            | Схема, `tests/api/ds/order-lunch/`, `docs/test-registry.json`                                              | VERIFIED (repo)         |
| Contract-first, API-first setup, BVA, UI/API parity за ID.                                                                                                                                                                                                                | `config/qa-test-standards.json`, `config/qa-anti-patterns.json` AP-004/006/007/009/014/018                 | VERIFIED                |

### Open Questions & Blockers

| Q-ID | Unknown                                                                                                              | Impacts        | Where to Verify                                                                                                                                                                                                      | Blocker |
| :--- | :------------------------------------------------------------------------------------------------------------------- | :------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------ |
| Q1   | Figma 403 для обох фреймів.                                                                                          | R1, R2, R4, R5 | Доступ або експорт [25394-306869](https://www.figma.com/design/bXhjQrkXHgKolcgb1YJEP7/Design?node-id=25394-306869) і [25402-354466](https://www.figma.com/design/bXhjQrkXHgKolcgb1YJEP7/Design?node-id=25402-354466) | yes     |
| Q2   | GitLab перенаправляє на sign-in (403). Схема доступна окремо.                                                        | R7, R8         | Доступ або диф [MR 683](https://gitlab.com/Rybak/towork-python-django/-/merge_requests/683) і [MR 700](https://gitlab.com/Rybak/towork-python-django/-/merge_requests/700)                                           | yes     |
| Q3   | Не підтверджені локатори графіка, очищення, барабана й «Повторити», endpoint CRM edit і формат неоплачуваного рядка. | R1–R6          | Dev DOM/network, включно з тим, чи «Повторити» відкриває форму або створює запис                                                                                                                                     | yes     |
| Q4   | Чи змінює обід планову вартість зміни у V25? За яким округленням?                                                    | R8             | BE/BA та контрольна пара dev після уточнення                                                                                                                                                                         | yes     |
| Q5   | OpenAPI не описує POST 400. Точні ключі помилок і дробова тривалість потребують звірки.                              | R7             | BE або цільова перевірка dev після погодження                                                                                                                                                                        | no      |

### Architectural Trade-offs

- **Option A (Chosen).** Контракт у API, взаємодія й відображення у Web.
- **Option B (Rejected).** Наскрізний сценарій каскадує збої між екранами.
- Три стани в одному каталозі. Межі API і UI окремі.

### Implementation Tasks

#### T1 (Stage A) — Контракт і каталог

- Modify: `shared/api/common/schemas/order.schema.ts`
- Modify: `shared/helpers/orderLunchCases.ts`
- [ ] Оновити споживачів контракту двох полів і типізований каталог станів. Прибрати умови, засновані на вилученій ставці. Після T3 виконати `npm run typecheck`.

#### T2 (Stage B) — Підготовка [depends: T1]

- Read: `shared/api/common/ordersApi.ts`
- Read: `shared/helpers/cleanupRegistry.ts`
- Read: `tests/web/ds/hr/pages/HrOrderSecurityPage.ts`
- Read: `tests/web/ds/crm/pages/ActiveOrdersPage.ts`
- Create: `tests/web/ds/hr/pages/HrOrderLunchPage.ts`
- Create: `tests/web/ds/crm/pages/CrmOrderLunchPage.ts`
- [ ] `requireDsHrWebEnv` і `requireDsCrmWebEnv`. Перевірити AQATEST, підготувати сесії й довідники. Локатори Q3 у Page Objects.
- [ ] Через `OrdersApi` створити передумови. Зареєструвати ID навіть при неочікуваному 201. `cleanupOrderAsCrm` для власних ID AQATEST, перевірити результат.

#### T3 (Stage C) — Цільові тести [depends: T2]

- Modify: `tests/api/ds/order-lunch/order-lunch.positive.api.spec.ts`
- Modify: `tests/api/ds/order-lunch/order-lunch.negative.api.spec.ts`
- Modify: `tests/api/ds/order-lunch/README.md`
- Create: `tests/web/ds/hr/specs/order-lunch/order-lunch.positive.web.spec.ts`
- Create: `tests/web/ds/hr/specs/order-lunch/order-lunch.negative.web.spec.ts`
- Create: `tests/web/ds/hr/specs/order-lunch/README.md`
- Create: `tests/web/ds/crm/specs/order-lunch/order-lunch.positive.web.spec.ts`
- Create: `tests/web/ds/crm/specs/order-lunch/order-lunch.negative.web.spec.ts`
- Create: `tests/web/ds/crm/specs/order-lunch/README.md`
- [ ] Пілот `API-LUNCH-002` і `HR-LUNCH-001`. POST 201 з `30/true` без `lunch_rate`. Розбіжності записати у Findings.
- [ ] Оновити API оракули. 008/009 втратили критерій. Прибрати залежні від ставки дані, assertion у 012 та варіанти вилученого поля в 014. Чинний контроль ролей 012 перевірити в цільовому запуску.
- [ ] Додати 9 Web сценаріїв. Обидва Redmine URL у `test.describe`. README почати з Run Commands.
- [ ] Пілот через `--grep` за ID, потім ці ID виключити через `--grep-invert`. 007 після Q4.
    - `TEST_ENV=dev npm run run:compact -- npx playwright test --config=config/playwright.config.ts --project=api tests/api/ds/order-lunch/ --grep 'API-LUNCH-00[1-7]|API-LUNCH-01[02]' --repeat-each=1`
    - `TEST_ENV=dev npm run run:compact -- npx playwright test --config=config/playwright.config.ts --project=hr --project=crm tests/web/ds/hr/specs/order-lunch/ tests/web/ds/crm/specs/order-lunch/ --repeat-each=1`
- [ ] `npm run registry:sync`, `npm run wiki:sync`, `npm run verify`, `npm run test:infra`. Оркестратор з `repeat_each=1`, `run_mutation_check=False`, `skip_review=True`, `run_affected_tests=False` і цільовим `extra_test_cmd`.

### Review Focus

1. Застаріла вимога ставки (T1/T3).
2. Очищення лишає `true` (D3).
3. Мобільний барабан приймає значення поза шкалою (D4).
4. «Повторити» копіює інше замовлення (D2/D6).
5. Модерація маскує зламану автоактивацію (D7, ідентичний контроль).

## 4. Test List

За префіксом ID файли в `tests/web/ds/hr/specs/order-lunch/`, `tests/web/ds/crm/specs/order-lunch/` або `tests/api/ds/order-lunch/`. P = `order-lunch.positive.{web,api}.spec.ts`, N = `order-lunch.negative.{web,api}.spec.ts`. `CleanupRegistry` для всіх створених замовлень. API: 7 основних, 012 суміжний, 007 після Q4. Web: 6 HR і 3 CRM.

| ID                | File | Tags                                              | Dataset    | Scenario & Assertions                                                                                                                                                        |
| :---------------- | :--- | :------------------------------------------------ | :--------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[HR-LUNCH-001]`  | P    | @ds_hr @mutating @smoke @positive                 | D1         | Блок під другим інтервалом. Список 5..90/5. Обрати 30, «Оплачується як робочий час» початково активне, ставки немає. Summary 30 хв + режим, POST 201 і GET ID дають 30/true. |
| `[HR-LUNCH-002]`  | P    | @ds_hr @mutating @regression @positive            | D2         | 45 і «Не оплачується — віднімається від робочого часу». Назад із summary і вперед, 45 і режим лишаються. POST 201 і GET дають 45/false.                                      |
| `[HR-LUNCH-003]`  | N    | @ds_hr @mutating @regression @negative            | D3         | Пропустити тривалість. Summary без оплачуваного режиму, POST 201 і GET дають null/false.                                                                                     |
| `[HR-LUNCH-004]`  | N    | @ds_hr @prod_safe @regression @boundary           | D4         | Барабан із точними 18 значеннями. Вибрати 5 й 90, перевірити обидва після повторного відкриття. Без горизонтального переповнення й відправлення форми. Закрити контекст.     |
| `[HR-LUNCH-005]`  | P    | @ds_hr @mutating @regression @positive            | D1–D3      | Desktop/mobile, для правильного detail ID блок «30 хв · Оплачується як робочий час», 45 хв + неоплачуваний режим, «—» відповідно.                                            |
| `[HR-LUNCH-006]`  | P    | @ds_hr @mutating @regression @positive            | D1–D3, D6  | «Повторити» з трьох джерел має 30/true, 45/false, null/false. Oracle форми або нового ID і GET за Q3. Пара джерела незмінна.                                                 |
| `[CRM-LUNCH-001]` | P    | @ds_crm @mutating @smoke @positive                | D1, D2     | «Оплата» підставляє 30/true. Зміна →45/false→30/true. Мережа, GET і повторне відкриття дають точну пару, запит без ставки.                                                   |
| `[CRM-LUNCH-002]` | N    | @ds_crm @mutating @regression @negative           | D1, D3     | Очистити оплачувану перерву. Запит і GET дають null/false. Після перезавантаження «—», тривалість порожня.                                                                   |
| `[CRM-LUNCH-003]` | P    | @ds_crm @mutating @regression @positive           | D1–D3      | Desktop/mobile, для правильного detail ID 30 хв + оплачуваний, 45 хв + неоплачуваний, «—».                                                                                   |
| `[API-LUNCH-001]` | P    | @ds_api @mutating @smoke @positive                | D2, D3     | POST 201. Пропущені поля й явне null/false дають null/false; 45/false зберігається. GET HR звіряє пару й ID.                                                                 |
| `[API-LUNCH-002]` | P    | @ds_api @mutating @smoke @positive                | D1         | POST 201 без ставки, 30/true в POST, HR/CRM GET і одному CRM list item за ID. Деталі без `lunch_rate`.                                                                       |
| `[API-LUNCH-003]` | P    | @ds_api @mutating @regression @positive           | D1, D5, D6 | POST 201 з 0/32767, CRM GET з точними значеннями. Зберегти BE варіант null/true за чинним контрактом, звірити його в Q5. CRM clone 201, новий ID, GET 30/true.               |
| `[API-LUNCH-004]` | P    | @ds_api @mutating @smoke @positive                | D1–D3      | PATCH 200: null/false → 45/false → 30/true → 30/true → 30/false → null/false. Окремий PATCH лише хвилин зберігає прапорець. GET після кожної зміни, active/moderation.       |
| `[API-LUNCH-005]` | P    | @ds_api @mutating @smoke @positive                | D2, D7     | Ідентичний неоплачуваний контроль → active. Лише false→true, 30→60, 30→null → moderation.                                                                                    |
| `[API-LUNCH-006]` | P    | @ds_api @mutating @regression @positive           | D1, D3, D7 | Ідентичні оплачуваний і порожній контролі → active. Лише true→false або null→30 → moderation.                                                                                |
| `[API-LUNCH-007]` | P    | @ds_api @mutating @regression @positive           | D7         | Після Q4. Для інформаційного режиму точна рівність ставки та вартості, для нового розрахунку однакова ставка й очікувана дельта за погодженою формулою.                      |
| `[API-LUNCH-010]` | N    | @ds_api @mutating @regression @boundary           | D5         | По одній невалідній зміні в POST/PATCH. PATCH 400, POST і ключі після Q5. GET після відхиленого PATCH дорівнює знімку.                                                       |
| `[API-LUNCH-012]` | N    | @ds_api @mutating @regression @negative @security | D2         | Наявний контроль ролей POST/PATCH, прапорець і хвилини після відмови незмінні.                                                                                               |

## Findings & Discovered Weak Spots

- [x] Звірено Redmine, dev OpenAPI, початковий Web DOM та API suite.
- [x] На dev HR компанії AQATEST. Пілот API-LUNCH-002 пройшов 1/1, POST/HR/CRM/list зберігають 30/true без ставки. Typecheck пройшов.
- [ ] Для сумісності попередніх споживачів lunch_rate у спільній схемі поки optional. Решта старих тестів потребує адаптації.
- [x] `verify-plan.mjs` пройдено. Враховано незалежну перевірку щодо 012, null/true й цільового запуску.

- [x] На dev 11 API кейсів пройшли, API-LUNCH-007 очікує Q4. HR-LUNCH-007 на desktop пройшов із фікстурою адреси; збереження та Business mobile ще відкриті.
- [x] CRM-LUNCH-003 пройшов на desktop/mobile для трьох станів, API GET і очищення. Mobile «Оплата» потрібно розгорнути.

- [x] CRM-LUNCH-001 пройшов для переходу 30/true → 35/false із перевіркою PATCH і GET. Зворотний перехід та очищення залишаються відкритими.

- [x] API-LUNCH-008 і API-LUNCH-004 пройшли на dev: PATCH валідація, незмінний стан та відповідь на успішні зміни.

- [x] Повторна перевірка dev: API-LUNCH-007 підтвердив однакові shift_cost/hourly_rate; HR-LUNCH-007 пройшов після виправлення вибору з клавіатури. CRM-LUNCH-003 пройшов, CRM-LUNCH-001 двічі не пройшов через нестабільний список у тесті, поведінку продукту за цим прогоном не визначено.

- [x] Dev «Повторити»: для 30/true review показує 30 хв і оплачуваний режим; для 45/false — 45 хв і неоплачуваний режим. Джерела видалено.
- [ ] Dev «Повторити» для null/false: review показує «– –» та «Оплачується як робочий час»; очікування HR-LUNCH-003 передбачає відсутність оплачуваного режиму. Публікацію та payload не перевірено.
- [x] Видалено два залишені попередніми тайм-аутами замовлення AqaLunchEdit у компанії AQATEST; пошук за точними іменами після видалення повернув 0.

- [x] Dev: створення й публікація через Business із 30/true та 30/false, POST 201 і GET підтвердили значення. Обидва тестові замовлення видалено.
