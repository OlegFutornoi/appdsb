# API-тести життєвого циклу змін DSB (`tests/api/dsb/shift-lifecycle/`)

## Команди запуску

| Сценарій / Область                                                                                                                             | CLI-команда                                                                                                                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Повний цикл DSB — Контрактор 1 (за замовчуванням, замовлення зберігається)                                                                     | `npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/full-shift-flow.positive.api.spec.ts"`                                                                                                                                                                 |
| Повний цикл DSB — Контрактор 2 (замовлення зберігається)                                                                                       | `DSB_CONTRACTOR_SLOT=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/full-shift-flow.positive.api.spec.ts"`                                                                                                                                           |
| Повний цикл DSB — 5 годин відпрацювання через `new_time` (швидкий прогін, утримання 2 сек)                                                     | `SHIFT_DURATION_HOURS=5 SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/full-shift-flow.positive.api.spec.ts"`                                                                                                                |
| Повний цикл DSB — з автоматичним очищенням (видаленням) створеного замовлення                                                                  | `npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/full-shift-flow.positive.api.spec.ts" --cleanup`                                                                                                                                                       |
| Повний цикл DSB — Контрактор 2 з усіма параметрами (5 год, утримання 2 сек, автоочищення)                                                      | `DSB_CONTRACTOR_SLOT=2 SHIFT_DURATION_HOURS=5 SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/full-shift-flow.positive.api.spec.ts" --cleanup`                                                                                |
| Недомашній магазин (штрихкод ECC) — Контрактор 3 (Stage, замовлення зберігається)                                                              | `DSB_CONTRACTOR_SLOT=3 npm run run:tests -- api --env=staging --spec="tests/api/dsb/shift-lifecycle/external-store-barcode.positive.api.spec.ts"`                                                                                                                                |
| Недомашній магазин (штрихкод ECC) — Контрактор 4 (Stage, 5 год, автоочищення)                                                                  | `DSB_CONTRACTOR_SLOT=4 SHIFT_DURATION_HOURS=5 SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=staging --spec="tests/api/dsb/shift-lifecycle/external-store-barcode.positive.api.spec.ts" --cleanup`                                                                     |
| Оцінка вже підтвердженої (`agreed`) зміни — позитивні сценарії ([Redmine #23575](https://redmine.eco-n-tech.co.uk/issues/23575))               | `SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/rate-agreed-shift.positive.api.spec.ts" --cleanup`                                                                                                                           |
| Оцінка вже підтвердженої (`agreed`) зміни — негативні, BVA та OWASP Security ([Redmine #23575](https://redmine.eco-n-tech.co.uk/issues/23575)) | `SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/rate-agreed-shift.negative.api.spec.ts" --cleanup`                                                                                                                           |
| Повний набір тестів оцінки `agreed` зміни (Positive + Negative/BVA/Security)                                                                   | `SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/rate-agreed-shift." --cleanup`                                                                                                                                               |
| Усі API-тести DSB за тегом                                                                                                                     | `npm run run:tests -- api --env=dev --tag=@dsb_api`                                                                                                                                                                                                                              |
| AQTEST · одна оплачувана зміна, без автоочищення                                                                                               | `TEST_ENV=prod ALLOW_PROD_MUTATIONS=true SHIFT_DURATION_HOURS=1 SHIFT_DAYS_COUNT=1 CLEANUP_AFTER_TEST=false npx playwright test --config=config/playwright.config.ts --project=api tests/api/dsb/shift-lifecycle/rate-agreed-shift.positive.api.spec.ts --retries=0 --workers=1` |

## Вибір слоту контрактора (1, 2, 3 або 4)

Вибір контрактора для проходження зміни здійснюється через змінну оточення `DSB_CONTRACTOR_SLOT`:

- `DSB_CONTRACTOR_SLOT=1` (за замовчуванням для `full-shift-flow`) — використовує `DSB_CONTRACTOR_1_PHONE` (`+380770000001`).
- `DSB_CONTRACTOR_SLOT=2` — використовує `DSB_CONTRACTOR_2_PHONE` (`+380770000002`).
- `DSB_CONTRACTOR_SLOT=3` (за замовчуванням для `external-store-barcode`, недомашній магазин) — використовує `DSB_CONTRACTOR_3_PHONE` (`+380991499522`).
- `DSB_CONTRACTOR_SLOT=4` (для `external-store-barcode`, недомашній магазин) — використовує `DSB_CONTRACTOR_4_PHONE` (`+380964481862`).

## Доступні змінні та параметри конфігурації

Ви можете комбінувати такі змінні оточення та прапорці перед командою:

| Параметр                     | Опис                                                        | Значення за замовчуванням         | Приклад                         |
| ---------------------------- | ----------------------------------------------------------- | --------------------------------- | ------------------------------- |
| `DSB_CONTRACTOR_SLOT`        | Вибір контрактора (слот 1 або 2)                            | `1`                               | `DSB_CONTRACTOR_SLOT=2`         |
| `SHIFT_DURATION_HOURS`       | Тривалість зміни в годинах, яка встановлюється в `new_time` | `4`                               | `SHIFT_DURATION_HOURS=5`        |
| `SHIFT_WORK_HOLD_SECONDS`    | Реальне очікування активного статусу `working` перед `stop` | `15`                              | `SHIFT_WORK_HOLD_SECONDS=2`     |
| `SHIFT_START_OFFSET_MINUTES` | Зсув старту зміни від поточного часу (у хвилинах)           | `5`                               | `SHIFT_START_OFFSET_MINUTES=10` |
| `--cleanup`                  | Автоматичне видалення замовлення після успішного тесту      | вимкнено (замовлення залишається) | `--cleanup`                     |
| `--env=<env>`                | Цільове середовище (`dev`, `staging`, `prod`)               | `dev`                             | `--env=dev`                     |

### Приклади команд із повним набором параметрів

1. **Контрактор 1 — 5 годин відпрацювання, швидкий прогін (2 секунди утримання) та автоочищення замовлення:**

```bash
SHIFT_DURATION_HOURS=5 SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/full-shift-flow.positive.api.spec.ts" --cleanup
```

2. **Контрактор 2 — 8 годин відпрацювання, зсув старту на 15 хв, без видалення замовлення (для перевірки в адмінці/кабінеті HR):**

```bash
DSB_CONTRACTOR_SLOT=2 SHIFT_DURATION_HOURS=8 SHIFT_START_OFFSET_MINUTES=15 SHIFT_WORK_HOLD_SECONDS=3 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/full-shift-flow.positive.api.spec.ts"
```

3. **Контрактор 2 — повний набір з автоочищенням:**

```bash
DSB_CONTRACTOR_SLOT=2 SHIFT_DURATION_HOURS=5 SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/full-shift-flow.positive.api.spec.ts" --cleanup
```

## Опис тестового покриття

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
- **`rate-agreed-shift.positive.api.spec.ts`** ([Redmine #23575](https://redmine.eco-n-tech.co.uk/issues/23575)):
    - **`[DSB-SHIFT-003]`** — HR підтверджує зміну у статус `agreed` без попередньої оцінки (`control_rating: null`), виставляє оцінку `4` із коментарем через `POST /v1/users/contact-person/shift-rating/contractor-shift/{id}/rate/`, перевіряє `status === 'agreed'`, `control_name`, `control_phone` та збереження на `GET`.
    - **`[DSB-SHIFT-004]`** — Гранична максимальна оцінка `5` без `control_comment` для підтвердженої (`agreed`) зміни + перевірка збереження на `GET`.
    - **`[DSB-SHIFT-005]`** — Гранична мінімальна оцінка `1` із коментарем для підтвердженої (`agreed`) зміни + перевірка `control_name`/`control_phone` на `GET`.
- **`rate-agreed-shift.negative.api.spec.ts`** ([Redmine #23575](https://redmine.eco-n-tech.co.uk/issues/23575)):
    - **`[DSB-SHIFT-006]`** — Блокування оцінки у статусах `applied` та `assigned` (`400`, у тексті помилки більше немає `agreed`, `control_rating` лишається `null`).
    - **`[DSB-SHIFT-007]`** — Заборона повторного оцінювання вже оціненої `agreed` зміни через обидва ендпоінти (`/shift-rating/.../rate/` та `/orders/.../rate/` → `400 "Rating has already been submitted for this shift."`, імутабельність оцінки на `GET`).
    - **`[DSB-SHIFT-008]`** — BVA для `control_rating` (`0`, `-1`, `6`, `3.5`, `"abc"`, `null`, `{}`) та ідентифікаторів (`nil UUID` → `404`, невалідний UUID → `400`).
    - **`[DSB-SHIFT-009]`** — OWASP API Security: API2 (відсутній/невалідний JWT → `401`), API5 BFLA (JWT контрактора → `403`), API3 Mass Assignment (ігнорування підмінених `status`/`to_pay`/`control_name`/`control_phone`) та API8 XSS/SQLi-безпека `control_comment`.
