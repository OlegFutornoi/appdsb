# Bug Report — Backend Shift Lifecycle & Orders API (`dev`)

- **Дата:** `2026-11-28`
- **Середовище:** `DEV` (`https://dev.dospravy.com.ua/api`)
- **Джерело:** Автоматизований негативний/security/concurrency прогін `[API-SHIFT-003, 004, 006, 010, 012]`
- **Статус даних:** Усі тестові сутності, створені під час відтворення, видалені після прогону.

---

## BUG-01 [CRITICAL / SECURITY]: Cross-Company IDOR — HR однієї компанії може створювати замовлення від імені чужої компанії

- **Ендпойнт:** `POST /api/v1/orders/external/`
- **Автотест:** `[API-SHIFT-004]` ([order-creation.negative.api.spec.ts](../../tests/api/shift-lifecycle/order-creation.negative.api.spec.ts))

### Опис проблеми

Авторизований HR-користувач компанії **A** (`+380770000000`) може передати в полі `client` UUID **іншої компанії B** (`8ec92b27-920c-4abd-b7cf-a27aa494921b`). Бекенд не перевіряє належність `client` до компанії поточного `contact-person` і створює замовлення від імені чужої компанії.

### Приклад запиту (PoC)

```http
POST https://dev.dospravy.com.ua/api/v1/orders/external/
Authorization: Bearer <HR_COMPANY_A_JWT>
Content-Type: application/json

{
  "client": "8ec92b27-920c-4abd-b7cf-a27aa494921b",
  "category": "<VALID_LEAF_CATEGORY_UUID>",
  "name": "Вантажник",
  "gender": "any",
  "hourly_rate": "200",
  "is_open": true,
  "addresses": [
    { "city": "Київ", "street": "Хрещатик", "house_number": "1" }
  ],
  "order_time": [
    {
      "shift_period": ["2026-11-28", "2026-11-28"],
      "shifts": [{ "start": "17:10", "end": "21:10", "amount": 1 }],
      "hourly_rate": "200"
    }
  ]
}
```

### Результат

- **Actual:** `HTTP 201 Created` — створено ордер `754f09f8-8084-4146-8c48-010de59255f2` на чужу компанію.
- **Expected:** `HTTP 403 Forbidden` (або `400 Bad Request`) — для ролі HR/Supervisor `client` має жорстко братися з `request.user.company` або валідуватися на збіг із компанією користувача.

### Команда відтворення

```bash
npm run run:tests -- --env=dev --spec=tests/api/shift-lifecycle/order-creation.negative.api.spec.ts
```

---

## BUG-02 [CRITICAL / CONCURRENCY]: Race Condition — паралельний відгук створює дублікати `ContractorShift`

- **Ендпойнт:** `POST /api/v1/orders/contractor/shifts/apply/`
- **Автотест:** `[API-SHIFT-006]` ([apply-concurrency.negative.api.spec.ts](../../tests/api/shift-lifecycle/apply-concurrency.negative.api.spec.ts))

### Опис проблеми

Послідовний повторний відгук одного контрактора на ту саму зміну коректно блокується (`HTTP 400`). Але якщо контрактор (або подвійний тап / нестабільний мобільний інтернет) відправляє **2 одночасні запити** (`Promise.all`), обидва проходять перевірку унікальності до запису в БД і створюють **2 дублікати `ContractorShift`** на одну й ту саму зміну.

### Приклад запиту (PoC — 2 одночасні запити)

```http
POST https://dev.dospravy.com.ua/api/v1/orders/contractor/shifts/apply/
Authorization: Bearer <CONTRACTOR_JWT>
Content-Type: application/json

{
  "shifts": ["<ACTIVE_ORDER_SHIFT_UUID>"]
}
```

_(Відправити 2 паралельні запити одночасно, після чого викликати `GET /api/v1/orders/contractor/shifts/my/`)_

### Результат

- **Actual:** Обидва запити повертають `HTTP 200 OK`; у `GET /v1/orders/contractor/shifts/my/` для цього ордера з'являється **2 записи `ContractorShift`**.
- **Expected:** Лише 1 запит створює `ContractorShift` (`200/201`), другий отримує `400`/`409`; у БД завжди рівно `1` запис (додати `UniqueConstraint(contractor, shift)` на рівні БД + `transaction.atomic()` / `select_for_update()`).

### Команда відтворення

```bash
npm run run:tests -- --env=dev --spec=tests/api/shift-lifecycle/apply-concurrency.negative.api.spec.ts
```

---

## BUG-03 [HIGH / 500 CRASH]: Необроблений `HTTP 500 Internal Server Error` при порожньому `order_time: []`

- **Ендпойнт:** `POST /api/v1/orders/external/`
- **Автотест:** `[API-SHIFT-003]` ([order-creation.negative.api.spec.ts](../../tests/api/shift-lifecycle/order-creation.negative.api.spec.ts))

### Опис проблеми

При передачі порожнього масиву `"order_time": []` серіалізатор/в'ю не валідує мінімальну довжину списку і падає з необробленою серверною помилкою `500`.

### Приклад запиту (PoC)

```http
POST https://dev.dospravy.com.ua/api/v1/orders/external/
Authorization: Bearer <HR_JWT>
Content-Type: application/json

{
  "client": "<HR_COMPANY_UUID>",
  "category": "<VALID_LEAF_CATEGORY_UUID>",
  "name": "Вантажник",
  "gender": "any",
  "hourly_rate": "200",
  "is_open": true,
  "addresses": [
    { "city": "Київ", "street": "Хрещатик", "house_number": "1" }
  ],
  "order_time": []
}
```

### Результат

- **Actual:** `HTTP 500 Internal Server Error`.
- **Expected:** `HTTP 400 Bad Request` з валідаційним повідомленням для поля `order_time` (`allow_empty=False` / `min_length=1`).

---

## BUG-04 [HIGH / VALIDATION]: Створення ордера приймає дату в минулому, від'ємну ставку та не-leaf категорію

- **Ендпойнт:** `POST /api/v1/orders/external/`
- **Автотест:** `[API-SHIFT-003]` ([order-creation.negative.api.spec.ts](../../tests/api/shift-lifecycle/order-creation.negative.api.spec.ts))

### Опис проблеми

Ендпойнт створення замовлення пропускає бізнес-невалідні дані й створює ордери з `HTTP 201 Created`:

1. **Дата зміни у 2020 році** (`shift_period: ["2020-01-10", "2020-01-10"]`) → `HTTP 201` (створено ордер `2ea5ea2d-...`).
2. **Від'ємна погодинна ставка** (`hourly_rate: "-50"`) → `HTTP 201` (створено ордер `5d9bd86e-...`).
3. **Коренева категорія Level-0 замість leaf-спеціалізації** (`category: "<LEVEL_0_GROUP_UUID>"`) → `HTTP 201` (створено ордер `326bc9c6-...`).

_(Для порівняння: `amount: 0` на цьому ж ендпойнті коректно відхиляється з `HTTP 400`.)_

### Приклад запиту (PoC — від'ємна ставка)

```http
POST https://dev.dospravy.com.ua/api/v1/orders/external/
Authorization: Bearer <HR_JWT>
Content-Type: application/json

{
  "client": "<HR_COMPANY_UUID>",
  "category": "<VALID_LEAF_CATEGORY_UUID>",
  "name": "Вантажник",
  "gender": "any",
  "hourly_rate": "-50",
  "is_open": true,
  "addresses": [
    { "city": "Київ", "street": "Хрещатик", "house_number": "1" }
  ],
  "order_time": [
    {
      "shift_period": ["2026-11-28", "2026-11-28"],
      "shifts": [{ "start": "17:10", "end": "21:10", "amount": 1 }],
      "hourly_rate": "200"
    }
  ]
}
```

### Результат

- **Actual:** `HTTP 201 Created` для всіх 3 кейсів.
- **Expected:** `HTTP 400 Bad Request` — заборонити дати в минулому, `hourly_rate <= 0` та не-leaf категорії.

---

## BUG-05 [MEDIUM / FSM & VALIDATION]: Повторний `transit: start` повертає `200`, а невалідний `rate: 6` повертає `404`

- **Ендпойнти:**
    - `POST /api/v1/orders/contractor/shifts/{id}/transit/` (`[API-SHIFT-010]`)
    - `POST /api/v1/users/contact-person/orders/contractor-shift/{id}/rate/` (`[API-SHIFT-012]`)

### Опис проблеми

1. **Повторний `start` на вже активній зміні (`status = working`):** повертає `HTTP 200 OK` замість `400` (варто перевірити, чи не перезаписується `contractor_date_start` при повторному виклику).
2. **Неконсистентний статус при оцінці зміни (`rate`):** на `rate: -1` бекенд повертає `HTTP 400`, а на `rate: 6` (поза межами `1..5`) — `HTTP 404 Not Found`.

### Приклади запитів (PoC)

```http
# 1) Повторний start на зміні в статусі working
POST https://dev.dospravy.com.ua/api/v1/orders/contractor/shifts/<WORKING_SHIFT_UUID>/transit/
Authorization: Bearer <CONTRACTOR_JWT>
Content-Type: application/json

{ "trigger": "start" }
```

```http
# 2) Оцінка > 5 на підтвердженій зміні (agreed)
POST https://dev.dospravy.com.ua/api/v1/users/contact-person/orders/contractor-shift/<AGREED_SHIFT_UUID>/rate/
Authorization: Bearer <HR_JWT>
Content-Type: application/json

{ "rate": 6 }
```

### Результат

- **Actual:** `double start` → `HTTP 200`; `rate: 6` → `HTTP 404`.
- **Expected:** Обидва запити мають повертати `HTTP 400 Bad Request` із чітким описом помилки валідації / FSM.

---

## Додатково (дрібний баг форматування з позитивного флоу)

- **Ендпойнт:** `GET /api/v1/ws/notifications/` (`notification_type = "contractor_shift_applied"`) та `POST /api/v1/users/contact-person/orders/contractor-shift/{id}/status/` (`full_name`).
- **Проблема:** Коли у контрактора порожній `middle_name`, `contractor_name` / `full_name` формується з **подвійним пробілом** (`"Марія  БондаренкоQA"`), тоді як в інших сповіщеннях (`contractor_briefing_needed`, `shift_needs_approval`, `shift_needs_rating`) пробіл одинарний.
