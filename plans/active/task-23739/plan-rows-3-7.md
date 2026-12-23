# #23739 — План тестування відкладених Beat-пушів (#3 і #7)

> **Source of Truth:** Redmine [#23739](https://redmine.eco-n-tech.co.uk/issues/23739) & [#23423](https://redmine.eco-n-tech.co.uk/issues/23423)
> **Branch:** `task-23739`
> **Plan Mode:** `LITE`
> **Plan Status:** `READY`

## 1. Умови тригерів (зі скріншотів таблиці)

| Пункт  | Trigger                            | Celery Beat / Умова                                                                        | Очікуваний заголовок             | Очікуваний текст                                                                      |
| :----- | :--------------------------------- | :----------------------------------------------------------------------------------------- | :------------------------------- | :------------------------------------------------------------------------------------ |
| **#3** | `SERVICE_CONTRACT_SIGN_REMINDER`   | `dubidoc.notify_unsigned_service_contracts` (`*/5`), **`pending` service_contract >= 24h** | `Підпишіть договір`              | `Підпишіть договір, щоб мати змогу отримати винагороду за виконане успішно завдання.` |
| **#7** | `REACTIVATE_AFTER_CONFIRMED_SHIFT` | `order.notify_reactivate_after_confirmed_shift` (`*/5`) → `process_reactivation_pushes`    | `Не зупиняйся на досягнутому 🙌` | `Попередня зміна була успішною! Саме час обрати наступну зміну та продовжити`         |

## 2. Чому не робили в 1 прогон на PROD

- `DjangoAdminApi.updateAdminObjectFields()` **заблокований на `TEST_ENV=prod`** (`shared/api/common/djangoAdminApi.ts:699`) — міняти `created_at` / `updated_at` на PROD програмно заборонено.
- Тому є **2 варіанти**: швидкий на **DEV/STAGING** (5–10 хв з backdate через Django Admin) або чесний 2-фазний на **PROD** (seed зараз → очікування реального таймера → перевірка доставки на iPhone → cleanup).

## 3. Варіант A (Рекомендований для PROD) — 2-фазний прогон без злому БД

### Важлива передумова

- Не видаляти тестового контрактора (`D1`, окремий slot 3 або зарезервований slot 2) до завершення очікування!
- Контрактор має бути **залогінений на реальному iPhone**, щоб FCM device token (`GET /v1/notifications/uids/`) залишався активним весь період очікування.

### Кроки для #3 (`SERVICE_CONTRACT_SIGN_REMINDER`, >= 24h)

- [ ] **Phase 1 — Seed (сьогодні, ~30 с, 100% API):**
    1. Підготувати чистого контрактора (`city_desired: 'Миколаїв'`, `middle_name: 'Тестович'`), залогінити на iPhone (перевірити `device_token >= 1`).
    2. Виконати вже перевірену зв'язку: `POST /v1/users/contractor/documents/` (`201`) → `POST /v1/users/contractor/{id}/passport/` (`200`) → `POST /v1/users/contractor/{id}/passport/verify/` (`200`).
    3. Перевірити через `GET /v1/dubidoc/contractors/my/documents/`, що з'явився `service_contract` зі статусом `pending`, і зафіксувати `created_at` + `contractorId` у `logs/push-3-7-state.json`.
    4. **НЕ підписувати** договір і **НЕ видаляти** контрактора 24 години.
- [ ] **Phase 2 — Verify (через 24 год + 10 хв на Beat `*/5`):**
    1. Прочитати iOS Notification Center / push screenshot + `syslog` на тому ж iPhone.
    2. Зафіксувати: прийшов / не прийшов, точний заголовок/текст, deep link (куди веде при тапі).
    3. Видалити тестового контрактора після фіксації результату.

### Кроки для #7 (`REACTIVATE_AFTER_CONFIRMED_SHIFT`, Beat `*/5` + cooldown)

- [ ] **Phase 1 — Clarify Cooldown + Seed (~1 хв, 100% API):**
    1. Уточнити в бекенд-розробника (або по коду `process_reactivation_pushes`) **точний cooldown** після переходу зміни в `agreed` (напр., 1h / 24h / 7d) та чи є умова «немає активних/майбутніх змін».
    2. На **тому ж** контракторі (`D1`, поки чекаємо #3!) створити 1 ордер (`Миколаїв`, `1` грн, `is_open: true`), провести повний API-цикл до `agreed`, зафіксувати `orderId`, `contractorShiftId` і час `agreed`.
    3. **Одразу перевірити**, чи можна зробити `hardDeleteOrder` після cooldown (поки не мине cooldown, ордер **НЕ видаляти**, бо Beat може фільтрувати по існуючій `ContractorShift` зі статусом `agreed`).
- [ ] **Phase 2 — Verify (після `cooldown + 10 хв` на Beat `*/5`):**
    1. Перевірити iOS Notification Center / screenshot + `syslog` на iPhone (прийшов / не прийшов, текст, deep link).
    2. Виконати `hardDeleteOrder` (`ALLOW_PROD_HARD_DELETE=true`) для ордера з #7 і видалити контрактора `D1`.

## 4. Варіант B (Перевірено на STAGING Django Admin) — Обмеження

- [x] Перевірено `django_celery_beat/periodictask/` на `staging`: **обидва завдання активні (`*/5 * * * * Europe/Kyiv`)** — `dubidoc.notify_unsigned_service_contracts` та `order.notify_reactivate_after_confirmed_shift` (останній запуск `23.12.2026 17:55`).
- [x] Перевірено editable-поля в Django Admin (`staging`):
    - **`dubidoc/dubidocdocument/<id>/change/`:** editable лише **`status`** (`created_at` — **read-only**, тому backdate `-25h` для **#3** через Django Admin **неможливий**).
    - **`contractor/contractorshift/<id>/change/`:** editable **`status`, `date_start`, `date_end`** (`updated_at` / `created_at` — **read-only**). Якщо **#7** фільтрує по `date_end` — можна перевірити; якщо по `updated_at` / `agreed_at` — backdate через адмінку неможливий.
    - **`notification/pushresponse/`:** останні записи ще за `12.08.2026` (staging-історія пушів порожня за останні місяці).
- **Підсумок:** Для **#3** (і ймовірно **#7**) потрібен або **BE-девелопер** (DB backdate / ручний запуск Celery task на staging), або **Варіант A на PROD** (реальне очікування `24h` / `cooldown` на одному тестовому контракторі).

## 5. PROD Phase 1 — ВИКОНАНО (`2026-12-23T16:04:03Z` / `18:04 Kyiv`)

- [x] **Контрактор slot 2 (`***0002`):** `7c2092de-6b5d-4962-91ad-61985c69cf5d` — **залишено залогіненим на `iPhone admin`** (`deviceTokenRegistered: true`, `deviceCount: 1`). **НЕ видаляти до завершення перевірки!**
- [x] **#3 `SERVICE_CONTRACT_SIGN_REMINDER`:** створено `pending` `service_contract` у Dubidoc:
    - `id`: `a7ee8486-ef7d-4513-baab-be008d8acc7b`
    - `dubidoc_id`: `bb1c1e7e-a752-46e9-ae4a-877e4894f3b4`
    - **НЕ підписувати!** Перевірити пуш після **`2026-12-24 18:14 Kyiv` (`16:14 UTC`)**.
- [x] **#7 `REACTIVATE_AFTER_CONFIRMED_SHIFT`:** завершено зміну (`Миколаїв`, `1` грн) до `agreed` о `18:03:58 Kyiv`:
    - `orderId`: `e2574f29-6eee-48e4-b454-9d6683b9569f`
    - `contractorShiftId`: `67979471-304e-45fb-a86f-5e7920118861`
    - **НЕ видаляти ордер до завершення перевірки!** Після перевірки зробити `hardDeleteOrder` (`ALLOW_PROD_HARD_DELETE=true`) і видалити контрактора.
- Повний стан збережено в: `logs/push-3-7-prod-state.json`.
