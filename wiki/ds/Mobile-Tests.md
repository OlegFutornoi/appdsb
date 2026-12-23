# Mobile iOS Tests — До Справи (DS)

> Auto-generated from `tests/mobile/ds/specs/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Нативні UI-тести додатку До Справи (`com.towork`) на реальному iPhone (TestFlight).

## Зміст

- [`auth`](#auth)
- [`crm-invites`](#crm-invites)
- [`feed-calendar`](#feed-calendar)
- [`feed-chips`](#feed-chips)
- [`order-shift-calendar`](#order-shift-calendar)
- [`registration`](#registration)
- [`shift-queue`](#shift-queue)
- [`smoke`](#smoke)

---

<a id="auth"></a>

## Mobile DS (iOS) — Auth (`tests/mobile/ds/specs/auth/`)

### Команди запуску

| Тест                                                | Команда                                                                                             |
| :-------------------------------------------------- | :-------------------------------------------------------------------------------------------------- |
| Позитивний (логін телефон + OTP + збереження сесії) | `npm run run:tests -- --env=dev --spec=tests/mobile/ds/specs/auth/phone-otp-login.positive.spec.ts` |
| Негативний (неповний номер телефону — 8 цифр)       | `npm run run:tests -- --env=dev --spec=tests/mobile/ds/specs/auth/phone-otp-login.negative.spec.ts` |
| Усі auth-тести DS                                   | `npm run run:tests -- --env=dev --tag=@ds,@auth`                                                    |

### Що покриває

- **`phone-otp-login.positive.spec.ts`** (`[DS-AUTH-001]`): вхід у додаток DS за телефоном та OTP, звірка профілю з бекендом і збереження сесії після перезапуску додатку.
- **`phone-otp-login.negative.spec.ts`** (`[DS-AUTH-002]`): блокування переходу на екран OTP при введенні неповного номера телефону.

---

<a id="crm-invites"></a>

## DS CRM Invites Mobile iOS Tests (`#23535`)

### Run Commands

| Scenario / Suite                         | Command                                                                                                                                   |
| :--------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------- |
| Positive DS CRM Invites UI suite (`dev`) | `npm run run:tests -- ds --env=dev --spec=tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts`                                 |
| Negative DS CRM Invites UI suite (`dev`) | `npm run run:tests -- ds --env=dev --spec=tests/mobile/ds/specs/crm-invites/crm-invites.negative.spec.ts`                                 |
| Single case by ID (e.g. `DS-INVUI-001`)  | `npm run run:tests -- ds --env=dev --spec=tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts --mochaOpts.grep="DS-INVUI-001"` |

### Test Independence & API-First Seeding

Every test starts from a clean guest baseline (`ensureGuestBaseline`), deletes stale contractor data (`deleteByPhoneIfExists`), creates a fresh contractor + seeds **mixed regular scheduled orders** (dynamic current date + surrounding dates) AND **CRM personal invite order(s)** via API **before** logging into the DS iOS app, then verifies both UI behavior and CRM/Mobile API state, with guaranteed `CleanupRegistry` teardown in `afterEach`.

> **Build 1.8.0 (400) rule (`#126201`, `#126474`):** Only **1-shift** personal invites appear as a slot in `"Заплановані"`. **Multi-shift** invites (same-day 4-shift & multi-day) are removed from the calendar and remain only in `"Пропозиції вам"`, where tapping opens Vacancy Details to select & confirm shifts.

### Coverage Summary

- **`crm-invites.positive.spec.ts`** (`[DS-INVUI-001..008]`, `@ds`, `@mutating`, `@regression`, `@positive`, `@orders`):
    - `[DS-INVUI-001]` 1-shift invite on current date alongside regular orders: `"Заплановані"` calendar slot (`Обране для тебе`) direct `"Прийняти"`, CRM `confirmed`, badges cleared.
    - `[DS-INVUI-002]` 4-shift same-day invite alongside regular orders: absent from `"Заплановані"`, available in `"Пропозиції вам"` -> opens Vacancy Details to confirm shift, CRM `confirmed`, badges cleared (`#126201`, `#126474`).
    - `[DS-INVUI-003]` 1-shift invite on current date: calendar slot `"Відмовитися"` -> custom reason -> `"Надіслати"`, CRM `rejected` + `reject_reason`, 0 shifts, badges cleared.
    - `[DS-INVUI-004]` Multi-day invite (5 days) alongside regular orders: absent from `"Заплановані"`, confirms via `"Пропозиції вам"` -> Vacancy Details, CRM `confirmed`, badges cleared (`#126201`, `#126474`).
    - `[DS-INVUI-005]` Multi-day invite (5 days) alongside regular orders: zero calendar slots in `"Заплановані"`, stays in `"Пропозиції вам"` with pulsing badges (`#126201`, `#126474`).
    - `[DS-INVUI-006]` Decline via quick chip / `"Пропустити"` & pulsing badge clearance.
    - `[DS-INVUI-007]` Multi-invite badge persistence: resolving 1st of 2 invites keeps pulsing badges visible until 2nd invite is resolved.
    - `[DS-INVUI-008]` `"Пропозиції вам"` tab card -> opens Vacancy Details to select & confirm shift (`#126012`).
- **`crm-invites.negative.spec.ts`** (`[DS-INVUI-009..010]`, `@ds`, `@mutating`, `@regression`, `@negative`, `@orders`):
    - `[DS-INVUI-009]` DS Marketplace `"Пропозиції вам"` card has NO inline `"Прийняти"` / `"Відмовитися"` buttons (`#125750`, `#126012`).
    - `[DS-INVUI-010]` Multi-day invite absent from `"Заплановані"`; leaving Vacancy Details from `"Пропозиції вам"` without confirming keeps invite `invited` and pulsing badges active (`#126201`, `#126474`).

---

<a id="feed-calendar"></a>

## DS Feed Header Calendar (iOS)

> Source of Truth: Redmine [#23555](https://redmine.eco-n-tech.co.uk/issues/23555) (paired BE [#23573](https://redmine.eco-n-tech.co.uk/issues/23573))

### Run Commands

| Scope                                | Command                                                                                                                                                          |
| :----------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Positive suite (`dev`, real iPhone)  | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec ./tests/mobile/ds/specs/feed-calendar/feed-calendar.positive.spec.ts`                                 |
| Negative suite (`dev`, real iPhone)  | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec ./tests/mobile/ds/specs/feed-calendar/feed-calendar.negative.spec.ts`                                 |
| Read-only smoke (`[DS-FEEDCAL-001]`) | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec ./tests/mobile/ds/specs/feed-calendar/feed-calendar.positive.spec.ts --mochaOpts.grep DS-FEEDCAL-001` |
| All DS feed-calendar specs (`dev`)   | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec ./tests/mobile/ds/specs/feed-calendar/*.spec.ts`                                                      |

### Coverage Summary

- **`feed-calendar.positive.spec.ts`**
    - `[DS-FEEDCAL-001]` (`@prod_safe @smoke`): Verifies horizontal calendar renders from today (`Europe/Kyiv`) with no date selected by default, scrolls horizontally to future dates, collapses greeting on scroll down while keeping search/calendar sticky, restores on scroll up, and hides on Map view.
    - `[DS-FEEDCAL-002]` (`@mutating @smoke @regression`): Seeds a multi-shift order (Day+2 & Day+5), filters by Day+5 in the calendar, verifies the seeded order renders, and verifies re-tapping Day+5 deselects and restores the full feed.
    - `[DS-FEEDCAL-003]` (`@mutating @regression`): Seeds a Day+3 order with `Нічні зміни` advantage and verifies combined calendar date + quick filter chip intersection.
    - `[DS-FEEDCAL-006]` (`@mutating @regression`): Seeds a Day+3 combinatorial matrix via API (`no_experience`, `no_experience + weekend`, `no_experience + weekend + night_shift`, plus `Day+4` exclusion) and verifies calendar + all top filter chip combinations directly in UI without any UI login/logout/registration.
    - `[DS-FEEDCAL-007]` (`@mutating @regression @auth`): Deletes stale user & creates fresh contractor via API (zero UI registration), seeds Day+1/Day+2 orders, performs fast Phone+OTP login, verifies authenticated calendar + Day+1 filtering, and cleans up via `CleanupRegistry`.
- **`feed-calendar.negative.spec.ts`**
    - `[DS-FEEDCAL-004]` (`@prod_safe @negative @boundary`): Picks a future calendar date with 0 BE matches, verifies empty state (`"Результатів не знайдено"`) without subscription banner, and verifies feed recovery on deselect.
    - `[DS-FEEDCAL-005]` (`@prod_safe @negative @boundary`): Selects a future date, relaunches the app (`relaunchApp`), and verifies no stale date remains selected.

---

<a id="feed-chips"></a>

## DS Feed Quick Filter Chips (iOS)

> Source of Truth: Redmine [#23554](https://redmine.eco-n-tech.co.uk/issues/23554) (related BE/FE [#23553](https://redmine.eco-n-tech.co.uk/issues/23553))

### Run Commands

| Scope                                  | Command                                                                                                                                                      |
| :------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Positive suite (`dev`, real iPhone)    | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec ./tests/mobile/ds/specs/feed-chips/feed-chips.positive.spec.ts`                                   |
| Negative suite (`dev`, real iPhone)    | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec ./tests/mobile/ds/specs/feed-chips/feed-chips.negative.spec.ts`                                   |
| Read-only smoke (`[DS-FEEDCHIPS-001]`) | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec ./tests/mobile/ds/specs/feed-chips/feed-chips.positive.spec.ts --mochaOpts.grep DS-FEEDCHIPS-001` |
| All DS feed-chips specs (`dev`)        | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec ./tests/mobile/ds/specs/feed-chips/*.spec.ts`                                                     |

### Coverage Summary

- **`feed-chips.positive.spec.ts`**
    - `[DS-FEEDCHIPS-001]` (`@prod_safe @smoke`): Verifies all 8 chips from `GET /v2/orders/order/feed-filters/` render on Feed List in exact BE order with exact `enabled` state, hide on scroll down & reappear on scroll up, and are hidden on Map view.
    - `[DS-FEEDCHIPS-002]` (`@mutating @regression`): Seeds two active orders via API (`Нічні зміни` + `З проживанням` vs `Своє авто`), verifies single-chip recall + precision, multi-select AND intersection, compatibility with feed sorting, background/resume persistence, non-matching chip exclusion, and `CleanupRegistry` teardown.
- **`feed-chips.negative.spec.ts`**
    - `[DS-FEEDCHIPS-003]` (`@prod_safe @negative`): Verifies `"Віддалена робота"` (`is_available: false`) is disabled (`enabled=false`), ignores taps without altering feed state, and out-of-scope subscription UI is absent.
    - `[DS-FEEDCHIPS-004]` (`@prod_safe @negative @boundary`): Verifies a zero-match multi-chip combination renders `"Результатів не знайдено"` cleanly and recovers when chips are deselected.

---

<a id="order-shift-calendar"></a>

## DS Order Shift Calendar Mobile iOS Tests

> Redmine [#23609](https://redmine.eco-n-tech.co.uk/issues/23609)

### Run Commands

| Scenario / Suite                               | Command                                                                                                                                      |
| :--------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- |
| Full Order Shift Calendar Mobile Suite (`dev`) | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec tests/mobile/ds/specs/order-shift-calendar/`                                      |
| Positive Suite (`[DS-SHIFTCAL-001]`..`006`)    | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec tests/mobile/ds/specs/order-shift-calendar/order-shift-calendar.positive.spec.ts` |
| Negative Suite (`[DS-SHIFTCAL-007]`..`010`)    | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec tests/mobile/ds/specs/order-shift-calendar/order-shift-calendar.negative.spec.ts` |

### Coverage Summary

- **Positive (`order-shift-calendar.positive.spec.ts`):**
    - `[DS-SHIFTCAL-001]` Horizontal calendar replaces start/end dates, scrolls 7+ days, excludes gaps, and allows overnight shift.
    - `[DS-SHIFTCAL-002]` Multi-slot same-day selection, reopen preservation, deselection, and cross-day batch apply.
    - `[DS-SHIFTCAL-003]` Cross-day mixed full+free queue sheet `"Обрати інший час"` recovery to free-only apply.
    - `[DS-SHIFTCAL-004]` 60h security check `<60h` shield/warning block, `>=60h` apply, and post-CRM-confirm unlock.
    - `[DS-SHIFTCAL-005]` 3 status badges (confirmed, pending, queued) and same-day mixed-status priority.
    - `[DS-SHIFTCAL-006]` Order opened from `"Завдання"` shows `"Ваша зміна: <Дн>, <HH:MM–HH:MM>"` vs absent from Feed.
- **Negative (`order-shift-calendar.negative.spec.ts`):**
    - `[DS-SHIFTCAL-007]` Zero-selection and dismissed time-sheet tap apply sends zero backend applications.
    - `[DS-SHIFTCAL-008]` Guest browses horizontal calendar & time sheet without crash and apply opens login modal.
    - `[DS-SHIFTCAL-009]` Already-confirmed/pending/queued shifts cannot be duplicate-submitted.
    - `[DS-SHIFTCAL-010]` Stale-full race when Actor A fills a free shift between opening Order Details and tapping apply.

---

<a id="registration"></a>

## Mobile DS (iOS) — Registration (`tests/mobile/ds/specs/registration/`)

### Команди запуску

| Тест                                                                | Команда                                                                                                             |
| :------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------ |
| Позитивний (UI-реєстрація Contractor 2 + перевірка в CRM + cleanup) | `npm run run:tests -- --env=dev --spec=tests/mobile/ds/specs/registration/contractor-registration.positive.spec.ts` |
| Негативний (порожній сабміт + захист від обходу при перезапуску)    | `npm run run:tests -- --env=dev --spec=tests/mobile/ds/specs/registration/contractor-registration.negative.spec.ts` |
| Усі registration-тести DS                                           | `npm run run:tests -- --env=dev --tag=@ds,@registration`                                                            |

### Що покриває

- **`contractor-registration.positive.spec.ts`** (`[DS-REG-001]`): повна реєстрація контрактора через нативний iOS UI (ПІБ, місто, динамічні спеціалізації), крос-перевірка створення в CRM API і чисте видалення.
- **`contractor-registration.negative.spec.ts`** (`[DS-REG-002]`): валідація всіх обов'язкових полів при порожньому сабміті та перевірка, що перезапуск додатку не дозволяє обійти екран реєстрації.

---

<a id="shift-queue"></a>

## DS Mobile iOS Shift Queue Tests (`#23610`)

### Run Commands

| Scope / Scenario                        | Command                                                                                                                                                                                          |
| :-------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full Mobile Shift Queue suite (`dev`)   | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec tests/mobile/ds/specs/shift-queue/shift-queue.positive.spec.ts --spec tests/mobile/ds/specs/shift-queue/shift-queue.negative.spec.ts` |
| Positive Shift Queue flows (`@smoke`)   | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec tests/mobile/ds/specs/shift-queue/shift-queue.positive.spec.ts`                                                                       |
| Negative / Cancel flows (`@regression`) | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec tests/mobile/ds/specs/shift-queue/shift-queue.negative.spec.ts`                                                                       |
| Single case (`[DS-QUEUE-001]`)          | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec tests/mobile/ds/specs/shift-queue/shift-queue.positive.spec.ts --mochaOpts.grep "DS-QUEUE-001"`                                       |

### Coverage Summary

- **`shift-queue.positive.spec.ts`**
    - `[DS-QUEUE-001]` Single full shift (`is_full=true`) opens the queue sheet displaying `"Ви будете у черзі на цю зміну №1"` (`applications_count + 1`), shift chip, info text, and `"Чекати в черзі"` persists the queued application in backend without over-assignment.
    - `[DS-QUEUE-002]` Mixed full + free shift selection opens `"Ви у черзі на наступні зміни:"` with `"Решта змін чекають на підтвердження"` and `"Чекати в черзі"` submits both shifts.
    - `[DS-QUEUE-003]` Selecting only a free shift (`is_full=false`) bypasses the queue sheet and submits directly.
- **`shift-queue.negative.spec.ts`**
    - `[DS-QUEUE-004]` Tapping `"Обрати інший час"` on a single full shift dismisses the queue sheet and sends zero applications to backend.
    - `[DS-QUEUE-005]` Tapping `"Обрати інший час"` on a mixed full + free selection dismisses the queue sheet and sends ZERO applications (neither full nor free, per `#23610#note-3`/`#note-4`).

---

<a id="smoke"></a>

## Mobile DS (iOS) — Smoke (`tests/mobile/ds/specs/smoke/`)

### Команди запуску

| Тест                         | Команда                                                                                |
| :--------------------------- | :------------------------------------------------------------------------------------- |
| Запуск TestFlight-додатку DS | `npm run run:tests -- --env=dev --spec=tests/mobile/ds/specs/smoke/app-launch.spec.ts` |
| Усі smoke-тести DS           | `npm run test:ds:smoke`                                                                |

### Що покриває

- **`app-launch.spec.ts`** (`[DS-SMOKE-001]`): базовий запуск нативного iOS-додатку **До Справи (DS)** на реальному iPhone та перевірка рендеру UI-ієрархії.

---
