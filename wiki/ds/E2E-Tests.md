# E2E Cross-System Tests — До Справи (DS)

> Auto-generated from `tests/e2e/ds/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Наскрізні інтеграційні сценарії DS, що поєднують API кабінетів HR/CRM із реальним iPhone (WDIO + Appium XCUITest).

## Зміст

- [`analytics`](#analytics)
- [`app-rating`](#app-rating)
- [`milestone-push`](#milestone-push)
- [`order-cancel-guard`](#order-cancel-guard)
- [`shift-lifecycle`](#shift-lifecycle)

---

<a id="analytics"></a>

## DS Mobile Analytics E2E Tests (`#23500` & `#23541`)

### Run Commands

> Requires unlocked real iPhone (`ДоСправи DEV`) with Wi-Fi HTTP proxy pointing to Mac Proxyman (`proxyman-cli proxy-host`, SSL Proxying enabled for target API domain).
> **Fresh-install specs (`002`, `005`, `006`, `007`)** require deleting and reinstalling `ДоСправи DEV` (`com.towork`) from TestFlight without opening manually before each spec run.

| Scenario                                                 | Command                                                                                                                |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Live iPhone + Proxyman Analytics E2E (dev)               | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/ds/analytics/ds-analytics-events.positive.e2e.spec.ts`            |
| Fresh Onboarding + Tour + Analytics E2E (dev)            | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/ds/analytics/ds-onboarding-analytics.positive.e2e.spec.ts`        |
| First JDP Tour 1/3..3/3 + Analytics E2E (dev)            | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/ds/analytics/ds-jdp-tour-analytics.positive.e2e.spec.ts`          |
| Session Lifecycle (`install_session`) E2E (dev)          | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/ds/analytics/ds-session-lifecycle-analytics.positive.e2e.spec.ts` |
| Deeplink-to-Order Deferred `first_feed_viewed` (staging) | `npm run run:tests -- e2e --env=staging --spec=tests/e2e/ds/analytics/ds-deeplink-feed-viewed.positive.e2e.spec.ts`    |
| Organic Fresh Install `first_feed_viewed` (staging)      | `npm run run:tests -- e2e --env=staging --spec=tests/e2e/ds/analytics/ds-organic-feed-viewed.positive.e2e.spec.ts`     |
| Deeplink-to-Order Without Feed Visit (staging)           | `npm run run:tests -- e2e --env=staging --spec=tests/e2e/ds/analytics/ds-deeplink-feed-viewed.negative.e2e.spec.ts`    |
| All `#23541` `first_feed_viewed` specs (pattern)         | `npm run run:tests -- e2e --env=staging --spec="tests/e2e/ds/analytics/ds-*-feed-viewed.*.e2e.spec.ts"`                |

### Coverage

- **`ds-analytics-events.positive.e2e.spec.ts`**:
    - `[E2E-ANALYTICS-001]` Cold-launches `com.towork`, ensures Dev Tools Proxy (`proxyman-cli proxy-host`), switches SERP ↔ Map, opens JDP & taps Apply (no shift selected), navigates all 4 bottom tabs, captures `POST /api/v1/analytics/sessions/events/` via Proxyman HAR, and strictly asserts headers, `accepted`/`rejected`, cross-entity links (`search_id` -> `jdp_id`), unique `event_id`/`action_id` UUIDs, and Google Doc `session_search` §4 (`type: "map"`).
- **`ds-onboarding-analytics.positive.e2e.spec.ts`**:
    - `[E2E-ANALYTICS-002]` Verifies freshly installed `com.towork` onboarding slides (`Тут обираєте ви, а не вас!`, `Робота поруч із вами`, `Час під вашим контролем`), handles iOS system permission alerts (Push, Location, optional ATT), verifies SERP coach-mark tour `1/5`–`5/5` (including `Назад` navigation) & Address tooltip dismissal, auto-enables Dev Tools Proxy, and verifies `session_onboarding` batches in Proxyman HAR.
- **`ds-jdp-tour-analytics.positive.e2e.spec.ts`**:
    - `[E2E-ANALYTICS-003]` Verifies first-open JDP coach-mark tour `1/3`–`3/3` (`Як дістатись`, `Вибір зміни` with `Назад`, `Підтвердження зміни`) with Dev Tools Proxy active and asserts JDP tour `session_onboarding` (`Show`/`Finish`) + `session_jdp` events in Proxyman HAR.
- **`ds-session-lifecycle-analytics.positive.e2e.spec.ts`**:
    - `[E2E-ANALYTICS-004]` Runs on already-onboarded `com.towork` with Dev Tools Proxy active: records `X-Session-ID`, backgrounds app for `5s`, kills and reopens within 30m, and strictly asserts GA4 30-min session continuity (`X-Session-ID` unchanged) and `table: "install_session"` (`end_date`, `start_date`, mobile `flags` `8`/`16`) per `#23465` (`#124702` & `#124713`).
- **`ds-deeplink-feed-viewed.positive.e2e.spec.ts`** (`@e2e @ds @smoke @regression @positive @mutating @launch` — `#23541`):
    - `[E2E-ANALYTICS-005]` Fresh install launched via live active order OneLink deeplink (`OrdersApi`) -> onboarding -> Order JDP -> asserts `onboarding_complete` persisted and `first_feed_viewed` strictly absent (`0` in `analytics_productevent` DB + Proxyman/best-effort AppsFlyer HAR) -> navigates back to Feed -> asserts `first_feed_viewed` fires once and does not duplicate on SERP <-> Map switch.
- **`ds-organic-feed-viewed.positive.e2e.spec.ts`** (`@e2e @ds @regression @positive @mutating @launch` — `#23541`):
    - `[E2E-ANALYTICS-006]` Organic fresh install (no deeplink) -> onboarding -> Feed (SERP) -> asserts both `onboarding_complete` and `first_feed_viewed` persist once in `analytics_productevent` without duplication on SERP <-> Map switch.
- **`ds-deeplink-feed-viewed.negative.e2e.spec.ts`** (`@e2e @ds @regression @negative @mutating @launch` — `#23541`):
    - `[E2E-ANALYTICS-007]` Fresh install launched via live active order OneLink deeplink -> onboarding -> Order JDP -> backgrounds and terminates app without ever visiting Feed/Map -> asserts `onboarding_complete` persisted and `first_feed_viewed` strictly `0` in `analytics_productevent` DB and Proxyman/best-effort AppsFlyer HAR.

---

<a id="app-rating"></a>

## App Rating Popup (E2E — DS iOS + HR/CRM API)

Cross-system E2E tests verifying the **"Як вам застосунок?"** rating prompt triggered after a contractor completes and receives HR confirmation for **3 consecutive shifts** directly in the **До Справи (DS)** iOS app.

### Run Commands

| Scenario / Suite                                                    | Command                                                                                                   |
| :------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------- |
| Positive branch (`[E2E-RATE-001]` — «Подобається» → App Store)      | `npm run run:tests -- --env=dev --spec=tests/e2e/ds/app-rating/app-rating.positive.e2e.spec.ts`           |
| Negative branch (`[E2E-RATE-002]` — «Є зауваження» → Feedback form) | `npm run run:tests -- --env=dev --spec=tests/e2e/ds/app-rating/app-rating.negative.e2e.spec.ts`           |
| Positive branch with auto-cleanup                                   | `npm run run:tests -- --env=dev --spec=tests/e2e/ds/app-rating/app-rating.positive.e2e.spec.ts --cleanup` |
| Negative branch with auto-cleanup                                   | `npm run run:tests -- --env=dev --spec=tests/e2e/ds/app-rating/app-rating.negative.e2e.spec.ts --cleanup` |

> **Pre-requisites:** Real iPhone connected via USB with **До Справи** TestFlight build installed and Appium running (`npm run appium`).

### Coverage Summary

- **`app-rating.positive.e2e.spec.ts`** (`DS_CONTRACTOR_2_PHONE`):
    - **`[E2E-RATE-001]`** (`@e2e @ds @regression @positive @mutating @orders`): Fast API setup (registers fresh Contractor 2 + completes/confirms Shifts 1 & 2 + assigns Shift 3), logs into DS iOS UI (asserting no popup at 2 shifts), completes Shift 3 in UI → HR confirms → captures screenshot + iOS Firebase `syslog` → verifies **"Як вам застосунок?"** appears → taps **"Подобається"** → **"Оцініть нас у App Store"** → **"Оцінити застосунок"** (In-App Review).
- **`app-rating.negative.e2e.spec.ts`** (`DS_CONTRACTOR_1_PHONE`):
    - **`[E2E-RATE-002]`** (`@e2e @ds @regression @negative @mutating @orders`): Fast API setup (registers fresh Contractor 3 + completes/confirms Shifts 1 & 2 + assigns Shift 3), logs into DS iOS UI (asserting no popup at 2 shifts), completes Shift 3 in UI → HR confirms → captures screenshot + iOS Firebase `syslog` → verifies **"Як вам застосунок?"** appears → taps **"Є зауваження"** → selects chip **"Зручність"** + enters feedback text on **"Що можна покращити?"** → **"Відправити відгук"** → **"Дякуємо!"** → **"Закрити"**.

---

<a id="milestone-push"></a>

## Push Notifications E2E Suite (DS iOS)

### Run Commands

| Scenario / Suite                                             | Command                                                                                                                          |
| :----------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------- |
| **New Offer Push Smoke (`[E2E-PUSH-002]`, ~1m)**             | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/ds/milestone-push/new-offer-push.positive.e2e.spec.ts`                      |
| **Order Invite Sound Push (`[E2E-PUSH-004]`, ~2m)**          | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/ds/milestone-push/order-invite-push.positive.e2e.spec.ts`                   |
| **Shift End Reminder `-5m` (`[E2E-PUSH-003]`, ~2–5m)**       | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/ds/milestone-push/shift-reminder-end-push.positive.e2e.spec.ts`             |
| **5th Finished Shift Push (`[E2E-PUSH-001]`, keep data)**    | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/ds/milestone-push/fifth-finished-shift-push.positive.e2e.spec.ts`           |
| **5th Finished Shift Push (`[E2E-PUSH-001]`, with cleanup)** | `npm run run:tests -- e2e --env=dev --cleanup --spec=tests/e2e/ds/milestone-push/fifth-finished-shift-push.positive.e2e.spec.ts` |
| **Push Table Audit #23739 (`[E2E-PUSH23739-001..003]`)**     | `npm run run:tests -- e2e --env=dev --cleanup --spec=tests/e2e/ds/milestone-push/push-table-23739.e2e.spec.ts`                   |
| **Seed Rows #3 & #7 (`[E2E-PUSH23739-004]`, keep alive)**    | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/ds/milestone-push/seed-rows-3-7-prod.e2e.spec.ts`                           |
| **All Push E2E Tests**                                       | `npm run run:tests -- e2e --env=dev --spec="tests/e2e/ds/milestone-push/*.e2e.spec.ts"`                                          |

### Coverage Summary

- **`new-offer-push.positive.e2e.spec.ts`**
    - **`[E2E-PUSH-002]`** (`@e2e @ds @smoke @regression @positive @mutating @orders`): Fast canary test verifying end-to-end iOS push delivery (device token registration + SpringBoard Notification Center card + iOS `apsd` syslog) right after CRM approves a matching vacancy (`change-status -> active`).
- **`order-invite-push.positive.e2e.spec.ts`**
    - **`[E2E-PUSH-004]`** (`@e2e @ds @regression @positive @mutating @orders`): Verifies `order_invite` push delivery and `com.towork` `order_invite.caf` (`aps.sound`) syslog verification on a real iPhone (`#23678`; control `new_job` push is covered by `[E2E-PUSH-002]` and `[API-INVPUSH-002]`).
- **`shift-reminder-end-push.positive.e2e.spec.ts`**
    - **`[E2E-PUSH-003]`** (`@e2e @ds @regression @positive @mutating @orders`): Beat-aligned short-shift test (`date_end = nextBeatTick + 5m`) verifying that a contractor in `working` state receives the **`REMINDER_END`** push (**«Завершення зміни 🙌🏻»** / _«Натисніть «Завершити зміну», щоб усе зарахувалося.»_) 5 minutes before `date_end`, then finishes the shift in DS iOS UI and confirms via HR API.
- **`fifth-finished-shift-push.positive.e2e.spec.ts`**
    - **`[E2E-PUSH-001]`** (`@e2e @ds @regression @positive @mutating @orders`): Registers fresh Contractor 2 via API, completes Shifts #1–#4 via API with HR ratings (`5, 4, 5, 5`) submitted before confirmation (`agreed`), logs into DS iOS on a real iPhone (verifying `GET /v1/notifications/uids/` push token registration + moderation canary push), executes Shift #5 in DS iOS UI (`Start → Hold → Stop → Report`), submits HR rating `5` + confirms `agreed` (`completed_shifts_count == 5`), opens **"Завдання"** → confirmed Shift #5 (**"Зміну підтверджено"**), and runs a 5-layer push check for **`FIFTH_FINISHED_SHIFT`** (`🏆 Ви — надійний виконавець!`).
- **`push-table-23739.e2e.spec.ts`**
    - **`[E2E-PUSH23739-001..003]`** (`@e2e @ds @regression @mutating @orders`): API-triggered real-iPhone push table audit (`#23739`) verifying row `#20 ASSIGNED_SHIFT`, row `#21 FIRST_FINISHED_SHIFT`, negative row `#22 SHIFT_CONFIRMED`, and row `#4 VERIFIED_DOCUMENT` vs control row `#5 READY_FOR_SIGN_SERVICE_CONTRACT`.
- **`seed-rows-3-7-prod.e2e.spec.ts`**
    - **`[E2E-PUSH23739-004]`** (`@e2e @ds @regression @mutating @orders`): Seeds a pending `service_contract` (row `#3`) and an `agreed` shift (row `#7`) on a fresh contractor kept logged in on iPhone for delayed Celery Beat verification (`#23739`).

---

<a id="order-cancel-guard"></a>

## Order Cancel Push Notifications & Live Shift UI (DS E2E — Real iPhone)

> **Source of Truth:** Redmine [#23615](https://redmine.eco-n-tech.co.uk/issues/23615)

### Run Commands

| Scope / Case                             | Command                                                                                                                             |
| :--------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------- |
| Positive E2E suite (`001`, `003`, `004`) | `TEST_ENV=dev npx wdio run ./config/wdio.e2e.conf.ts --spec tests/e2e/ds/order-cancel-guard/order-cancel-push.positive.e2e.spec.ts` |
| Negative E2E suite (`002`)               | `TEST_ENV=dev npx wdio run ./config/wdio.e2e.conf.ts --spec tests/e2e/ds/order-cancel-guard/order-cancel-push.negative.e2e.spec.ts` |

### Coverage Summary

- **`order-cancel-push.positive.e2e.spec.ts`**:
    - **`[E2E-ORDERCANCEL-001]`**: Verifies on real iPhone that cancelling an order with 1 `agreed` + 2 `assigned` shifts delivers **exactly 1 deduplicated** FCM push notification in iOS Notification Center (`А1`, `А2`).
    - **`[E2E-ORDERCANCEL-003]`**: Verifies on real iPhone that `DELETE` of an `assigned` shift (`204`) delivers a push (`В7`) while cancelling a `miss_work` order sends `0` pushes.
    - **`[E2E-ORDERCANCEL-004]`**: Verifies on real iPhone that a live `working` shift remains visible and controllable (`Стоп`/`Пауза`) in the DS iOS app after the order is cancelled (`Б7`).
- **`order-cancel-push.negative.e2e.spec.ts`**:
    - **`[E2E-ORDERCANCEL-002]`**: Verifies **0** pushes arrive on iPhone when cancelling `agreed`-only / `applied`-only orders or when `DELETE` is blocked (`409`) on a mixed (`agreed` + `assigned`) shift (`А3`, `А4`, `В6`).

---

<a id="shift-lifecycle"></a>

## E2E — Cross-System Shift Lifecycle (`tests/e2e/ds/shift-lifecycle/`)

### Команди запуску

| Тест                                                              | Команда                                                                                                             |
| :---------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------ |
| Повний гібридний E2E на iPhone (залишити дані в HR)               | `npm run run:tests -- --env=dev --spec=tests/e2e/ds/shift-lifecycle/full-shift-flow.positive.e2e.spec.ts`           |
| Повний гібридний E2E на iPhone + автоочистка контрактора й ордера | `npm run run:tests -- --env=dev --cleanup --spec=tests/e2e/ds/shift-lifecycle/full-shift-flow.positive.e2e.spec.ts` |
| Усі E2E-тести                                                     | `npm run test:e2e`                                                                                                  |

> Потребує підключений та розблокований реальний iPhone із TestFlight-збіркою **До Справи (DS)**. Таймінги керуються централізовано через `config/shiftTestConfig.ts`.

### Що покриває

- **`full-shift-flow.positive.e2e.spec.ts`** (`[E2E-SHIFT-001]`): крос-системний тест **HR API ↔ CRM API ↔ реальний iOS-додаток DS** — HR створює вакансію з реальної спеціалізації контрактора → CRM модерує → контрактор логіниться на iPhone, знаходить вакансію, обирає день і слот часу, відгукується → HR підтверджує відгук → перевірка картки в табі «Завдання» → старт зміни на iPhone → утримання (`SHIFT_WORK_HOLD_SECONDS`) → стоп → відправка на перевірку → HR підтверджує `agreed` → аудит сповіщень, білінгу, лічильників та опціональна очистка (`--cleanup`).

---
