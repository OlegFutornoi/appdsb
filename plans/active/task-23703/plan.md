# #23703 — Картка ордера й вибір змін у DoSpravy Business

> **Source of Truth:** Redmine [#23703](https://redmine.eco-n-tech.co.uk/issues/23703), [#23704 — Android/iOS builds](https://redmine.eco-n-tech.co.uk/issues/23704), [Figma — дизайн DSB](https://www.figma.com/design/bXhjQrkXHgKolcgb1YJEP7/%D0%94%D0%BE%D0%A1%D0%BF%D1%80%D0%B0%D0%B2%D0%B8-Project-UI-Design-file?t=5c0eVtq6S8qsY2iN-0).
>
> **Branch:** `task-23703`
>
> **Plan Mode:** `FULL`
>
> **Plan Status:** `DRAFT`

## 1. Requirements Checklist

- [ ] R1. Фід і мапа: ставка, «виплата щотижня» для всіх ордерів, адреса, відстань, «Обрати зміну». Фід: без «Початок»/переваг, з «Миттєвий старт». D1–D3, D7, D8 → [API-DSBORDERCARD-001], [API-DSBORDERCARD-003], [API-DSBORDERCARD-004], [DSB-ORDERCARD-001], [DSB-ORDERCARD-002], [DSB-ORDERCARD-008].
- [ ] R2. Sticky-ставка, адреса й опис потрібного ордера. D1–D3 → [API-DSBORDERCARD-001], [DSB-ORDERCARD-002], [DSB-ORDERCARD-008].
- [ ] R3. День → час у нижній панелі. Індикатори, доступність і локальна дата відповідають слотам. D1–D5 → [API-DSBORDERCARD-005], [API-DSBORDERCARD-006], [DSB-ORDERCARD-003], [DSB-ORDERCARD-008].
- [ ] R4. Під днями видно вибір, CTA показує кількість і підсвічує блок без вибору. Відгук містить підтверджені слоти. D1, D2, D4–D6 → [API-DSBORDERCARD-002], [API-DSBORDERCARD-007], [API-DSBORDERCARD-008], [API-DSBORDERCARD-009], [API-DSBORDERCARD-011], [DSB-ORDERCARD-003], [DSB-ORDERCARD-004], [DSB-ORDERCARD-005], [DSB-ORDERCARD-008].
- [ ] R5. Доступний слот після withdraw можна обрати знову. Сусідні заявки збережені, недоступний слот заблокований. D1, D2, D4–D6 → [API-DSBORDERCARD-002], [API-DSBORDERCARD-009], [API-DSBORDERCARD-010], [API-DSBORDERCARD-011], [DSB-ORDERCARD-005], [DSB-ORDERCARD-006], [DSB-ORDERCARD-008].
- [ ] R6. Регресія картки запрошення, вкладки «Зміна» й екрана успішного відгуку. D1, D2, D6 → [DSB-ORDERCARD-004], [DSB-ORDERCARD-007], [DSB-ORDERCARD-008].
- [x] R7. Гість не подає відгук; списки A/B ізольовані. D1, D2, D6 → [API-DSBORDERCARD-012].

## 2. Dataset & Setup Architecture

- **Option A (Chosen):** API для правил і станів, iOS для UI та відгуку, Android для паритету.
- **Option B (Rejected):** Матриця в UI. Прихований CTA може маскувати серверний дефект.

### Dataset Discovery Analysis

Компанія → локація → ордер → слоти → відгуки A/B. Унікальний `testId`, збіг/виключення/порожній контроль. Дати фіксовані в `Europe/Kyiv`, GPS заданий. Спільні OTP-слоти послідовні.

### Required Dataset Matrix

<!-- prettier-ignore-start -->

| Dataset ID | Actors / Entities | States & Conditions | Requirements | Setup | Cleanup |
| --- | --- | --- | --- | --- | --- |
| D1 | HR/CRM, A/B, гість | Два виконавці однієї категорії, гість без сесії | R1–R7 | Ролі/OTP з env | Відновити стан пристрою |
| D2 | Активний ордер | Відома ставка/адреса, довгий опис, часи в одному дні й на різних днях | R1–R7 | `OrdersApi.createVacancyAsHr` | `CleanupRegistry` |
| D3 | Картки-контролі | Інша ставка/адреса, промо з/без бонусу, «Миттєвий старт», неактивний ордер зі спільним адресним маркером | R1–R3 | `OrdersApi`, `dsbBadgeSetup` як зразок | Прибрати промо й ордер |
| D4 | Стани слотів | Вільний, повний, A подав/призначений, B подав; два ID з однаковим часом за підтримки seed | R3–R5 | `ShiftsApi`, дії HR/CRM | Прибрати залежні заявки й ордер |
| D5 | Дати | Порожній день, минулий слот, 00:00, межа тижня/діапазону | R3–R5 | Фіксовані ISO timestamps | Прибрати ордер |
| D6 | Групи заявок | A: 2 слоти, частковий/повний withdraw; B: власний відгук. Окреме запрошення | R4–R7 | `ShiftsApi`, `InvitesApi` | Зняти активні відгуки, прибрати ордер |
| D7 | Геодані | Точки до/за 10 км і без GPS | R1 | Координати тестових локацій | Прибрати ордери, відновити GPS |
| D8 | Вибірка | Два збіги, інша категорія, порожній пошук, limit 1 | R1 | D2/D3 та контрольний запис | Прибрати ордери |

<!-- prettier-ignore-end -->

### Execution Sequence (3-Stage Pipeline)

1. **Stage A — Dataset & Factories.** Фікстури, очікувані ID/час/ставки та матриця варіацій.
2. **Stage B — API-Level Initial Setup.** Ролі → ордери → слоти → заявки. Реєстрація ID одразу, seed перевірити читанням.
3. **Stage C — Test Execution.** API → iOS → Android. UI + read-back за ID, `pollUntil()` для async, відсутність ефекту після позитивного контролю. Перевірити `CleanupRegistry.runAll()` у `finally`/`afterEach`.

## 3. Implementation Plan

### Goals

- Бекенд-контракти й негативи, потім мобільний UI за вкладеннями й станом API.

### Non-Goals

- CRM/HR UI, розрахунки виплат/бонусів і повний цикл зміни.

### Verified Facts (Evidence Ledger)

<!-- prettier-ignore-start -->

| Evidence | Source | Status |
| --- | --- | --- |
| Мапа, sticky-ставка, підсвічування, повторний відгук і вилучені поля фіда | #23703 journal #126494; #23704 підтверджує реліз 1.1.0 (50) | VERIFIED |
| 300/320 ₴/год, картки з/без промо; дні й стани; два слоти `20:00–0:00` з різними мітками | [Card 30653](https://redmine.eco-n-tech.co.uk/attachments/30653), [Details 30654](https://redmine.eco-n-tech.co.uk/attachments/30654), [Picker 30655](https://redmine.eco-n-tech.co.uk/attachments/30655) | VERIFIED |
| GET `/v2/orders/order/open/`, `{id}/`, `{id}/shifts/` → 200/401, за ID ще 404. `hourly_rate`, `rate_label`, `address_dict`; `include_past`, перетин дат і 10 км без адресного пошуку | `npm run api:lookup -- /v2/orders/order/ --product=dsb` | VERIFIED |
| `/v1/orders/contractor/shifts/`: POST `apply/` приймає `shifts` (200/400/401/403), `{id}/withdraw/` знімає один відгук, `withdraw/` з `apply_request` — групу, GET `my/` читає стан | Swagger, `shared/api/common/shiftsApi.ts` | VERIFIED |
| DSB onboarding покриває одиночний withdraw/reapply з 200/201. Zod фіда не вимагає ставки/адреси. `DsbCampaignScreen.cardSelector` залежить від «Початок:». ID вільні | DSB onboarding spec, `order.schema.ts`, `DsbCampaignScreen.ts`, `docs/test-registry.json` | VERIFIED |
| iPhone: DEV 1.1.0 (51), вхід і вкладка «Пошук» доступні. DEV GET фіда → 200 і порожній `results` для QA-актора. | `devicectl`, Appium, read-only API | VERIFIED |

<!-- prettier-ignore-end -->

### Open Questions & Blockers

<!-- prettier-ignore-start -->

| Q-ID | Unknown | Impacts | Verification | Blocker |
| --- | --- | --- | --- | --- |
| Q1 | [UNVERIFIED] Пряме посилання й embed Figma повертають CloudFront 403. Потрібно звірити іконки, кілька слотів на день, X/Back і множину CTA | R2–R4, iOS 003–004, Android | Figma: Feed `25908-366627`, Details `25908-360807`, Picker `25908-362253`, експорт або BA | yes |
| Q2 | [UNVERIFIED] Відстань/«Миттєвий старт», маршрут CTA, схема доступності, коди відмов і частковий успіх batch | R1, R3–R5, R7 | Пілоти на dev, debug network capture, BE | yes |
| Q3 | [UNVERIFIED] Релізні iOS/Android білди; seed однакових часів, минулих і повних слотів | R1–R6, API 005/006/009 | #23704, `npm run dump:dsb`, контрольні читання фікстур | yes |

<!-- prettier-ignore-end -->

### Architectural Trade-offs

- Один рядок таблиці на варіацію; локатори у Screen Object.

### Implementation Tasks

#### T1 (Stage A): Dataset & Contracts

- Create: `tests/api/dsb/order-card/support/order-card.api.support.ts`.
- Modify: `shared/api/common/shiftsApi.ts`, `shared/api/common/schemas/order.schema.ts` за потреби.
- [x] Зафіксувати Swagger-коди й окремо бізнес-правила для пілотів. Для POST покрити повтор і apply → withdraw → reapply. `npm run typecheck`.

#### T2 (Stage B): API Setup & Cleanup [depends: T1]

- Create: `shared/helpers/dsbOrderCardSetup.ts`.
- [ ] Засіяти D1–D8, перевірити cleanup через `cleanupOrderAsCrm`. Перед hard delete звірити власника й тестову компанію. Побічні записи реєструвати. `npm run typecheck`.

#### T3 (Stage C): DSB API [depends: T2]

- Modify: `tests/api/dsb/order-card/order-card.positive.api.spec.ts`
- Modify: `tests/api/dsb/order-card/order-card.negative.api.spec.ts`
- [x] Пілоти 001–002: звірити поля, точні коди й стан після повтору. Закріпити оракули Q2 перед негативами. Розбіжність із контрактом — дефект.
- [x] Виконати 003–007 та 008–012. 10 PASS, 2 FAIL. `TEST_ENV=dev npm run test:api -- tests/api/dsb/order-card --repeat-each=1`.

#### T4 (Stage C): iOS & Android [depends: T3]

- Modify: `tests/mobile/dsb/specs/order-card/order-card.positive.spec.ts`
- Modify: `tests/mobile/dsb/specs/order-card/order-card.negative.spec.ts`
- Create: `tests/mobile/dsb/screens/DsbOrderCardScreen.ts`.
- Modify: `tests/mobile/dsb/screens/DsbCampaignScreen.ts` за підтвердженої регресії locator, зі збереженням запрошень.
- [ ] Звірити вкладення й compact dump на DEV 51. Команди в [README](../../../tests/mobile/dsb/specs/order-card/README.md). Релізний 50 та Android 008 відкриті.
- [x] URL #23703 у `describe`, команди першими в README. `npm run registry:sync`, `npm run wiki:sync`, `npm run verify`, `npm run test:infra`. Цільовий запуск напряму: `run_workflow` недоступний.

### Review Focus

1. Підміна ордера — D2/D3/D7, API 001/003.
2. Злиття часу чи зсув дати — D4/D5, API 005/006.
3. Зайва заявка після відмови/повтору — D4/D6, API 007–009/011.
4. Withdraw зачіпає сусідню заявку — D6, API 002/010/012, iOS 006.
5. Locator «Початок:» і залишки заявок — T2/T4.

## 4. Test List

**12 API, 7 iOS, 1 ручний Android.** P/N — позитивний/негативний spec з T3/T4. API `@dsb_api @mutating`, mobile `@dsb @mutating`. Dev/staging, cleanup через `CleanupRegistry`.

### API

- [API-DSBORDERCARD-001] P `@smoke @positive` · D1–D3/D7. GET фіда/деталей/слотів 200. Звірити ID, ставку, одиницю, адресу, дати й промо з даними seed.
- [API-DSBORDERCARD-002] P `@smoke @positive` · D1/D2/D6. Подати два, зняти й повторити один. Точні активні ID після кожного кроку. Apply 200 за Swagger.
- [API-DSBORDERCARD-003] P `@regression @boundary` · D1–D3/D7/D8. Категорія + GPS, 9,9/10,1 км, адресний режим, сторінки limit 1. Збіги/виключення за ID, без дублів, пріоритет адреси.
- [API-DSBORDERCARD-004] N `@regression @negative` · D1–D3/D7/D8. Порожній пошук із позитивним контролем, GPS відсутній/неповний/поза межами, невідомий order ID. Точний fallback/код, без сторонніх даних.
- [API-DSBORDERCARD-005] P `@regression @boundary` · D1/D2/D4/D5. Краї діапазону, 00:00, межа тижня. Звірити ISO й локальні дати; два однакові часи мають окремі ID та стани A/B.
- [API-DSBORDERCARD-006] N `@regression @boundary` · D1–D5. Порожній день → 200/порожньо. Default vs `include_past=true`, невалідна дата й обернений діапазон за контрактом.
- [API-DSBORDERCARD-007] N `@regression @boundary` · D1/D2/D6. `shifts`: пропущене/null/порожнє, хибний тип/елемент, невідомий UUID. Точна помилка, нуль нових заявок. Контроль — один доступний слот.
- [API-DSBORDERCARD-008] N `@regression @negative` · D1/D2/D4–D6. Валідний + недоступний слот, різні ордери, максимум і максимум + 1 за наявності ліміту. Точний результат на слот і read-back.
- [API-DSBORDERCARD-009] N `@regression @negative` · D1/D2/D4–D6. Заповнений/закритий/минулий слот, у т. ч. після withdraw або застарілого GET. Точна відмова, стан незмінний. Повний слот — через призначення HR за потреби.
- [API-DSBORDERCARD-010] P `@regression @positive` · D1/D2/D6. Зняти групу через `apply_request`, подати підмножину. Точний набір, сусідня група збережена.
- [API-DSBORDERCARD-011] N `@regression @negative` · D1/D2/D4/D6. Дублі в batch, повтор і два одночасні відгуки A на один слот, повтор withdraw. У гонці з вільного стану рівно одна активна заявка A, повтор її зберігає. Коди — за Q2.
- [API-DSBORDERCARD-012] N `@regression @security` · D1/D2/D6. Фід/деталі/apply без сесії за контрактом. A/B бачать свої заявки, гість не створив запис.

### Mobile iOS

- [DSB-ORDERCARD-001] P `@smoke @positive` · D1–D3/D7. Фід/мапа: назва, бренд/лого, тип/№ локації, ставка, адреса, відстань, CTA, сталий текст виплати, промо з/без і «Миттєвий старт». Фід без «Початок»/переваг; також GPS заборонений.
- [DSB-ORDERCARD-002] P `@regression @positive` · D1–D3. Звірити маршрут CTA та ID фіда/мапи з деталями. Бренд, адреса й опис збігаються; ставка видима при scroll.
- [DSB-ORDERCARD-003] P `@regression @positive` · D1/D2/D4/D5. День → панель → час → «Обрати час». Звірити іконки й однакові часи. Розрізнити чернетку/X/Back і попередній підтверджений вибір за Q1.
- [DSB-ORDERCARD-004] P `@smoke @positive` · D1/D2/D6. Обрати 1/N змін, прибрати/додати, повернутися до дня. Лічильник = вибір; submit зберігає точні ID й показує успіх.
- [DSB-ORDERCARD-005] N `@regression @negative` · D1/D2/D4–D6. Порожній вибір підсвічує блок. Для порожнього/недоступного вибору 0 POST і 0 заявок. Застарілий слот відхилено, екрану успіху немає.
- [DSB-ORDERCARD-006] P `@regression @positive` · D1/D2/D4/D6. Зняти один з двох відгуків, обрати той самий слот і подати знову. Інша заявка збережена, активного дубля немає.
- [DSB-ORDERCARD-007] P `@regression @positive` · D1/D2/D6. CTA запрошення й вкладки «Зміна» відкривають потрібний запис.

### Android Manual

- [DSB-ORDERCARD-008] `@regression` · D1–D7. Build 50: фід/мапа, sticky-ставка, панель із системним Back, порожній/множинний вибір, успіх, withdraw/reapply, запрошення й «Зміна». Зберегти скриншоти й перевірені ID.

## Findings & Discovered Weak Spots

[Результати виконання](worklog.md) · [Рев’ю](review.md).

- DEV API: 10 PASS, 2 позаскопові BE-дефекти. [#23714](https://redmine.eco-n-tech.co.uk/issues/23714), [#23715](https://redmine.eco-n-tech.co.uk/issues/23715).
- DEV iOS 51: ставка sticky, порожній CTA підсвічує календар. У фіді та на мапі немає «виплата щотижня».
