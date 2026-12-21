# Mobile iOS Tests — До Справи Бізнес (DSB)

> Auto-generated from `tests/mobile/dsb/specs/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Нативні UI-тести додатку До Справи Бізнес (`ua.com.dospravy.business.app`) на реальному iPhone (TestFlight).

## Зміст

- [`app-update-push`](#app-update-push)
- [`crm-invites`](#crm-invites)
- [`order-card`](#order-card)
- [`promo-badges`](#promo-badges)
- [`smoke`](#smoke)

---

<a id="app-update-push"></a>

## DSB iOS App Update Push — `app_version` Sync & Device Lifecycle (`#23382`)

> **Source of Truth:** Redmine [#23382](https://redmine.eco-n-tech.co.uk/issues/23382) + companion [#23667](https://redmine.eco-n-tech.co.uk/issues/23667)

### Run Commands

| Scenario / Suite                            | CLI Command                                                                                                                                       |
| :------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| Full DSB iOS `app_version` suite (`dev`)    | `npm run run:tests -- dsb --env=dev --spec=tests/mobile/dsb/specs/app-update-push/app-update-push.positive.spec.ts`                               |
| `app_version` relaunch sync only (`dev`)    | `npm run run:tests -- dsb --env=dev --spec=tests/mobile/dsb/specs/app-update-push/app-update-push.positive.spec.ts --mochaOpts.grep=DSB-PUSH-009` |
| Single-device login/logout fix only (`dev`) | `npm run run:tests -- dsb --env=dev --spec=tests/mobile/dsb/specs/app-update-push/app-update-push.positive.spec.ts --mochaOpts.grep=DSB-PUSH-010` |

### Coverage Summary

- **`app-update-push.positive.spec.ts`** (`@dsb`, `@mutating`, `@regression`, `@positive`, `@auth`):
    - `[DSB-PUSH-009]` Verifies DSB iOS registers an `ios` device with non-empty `app_version`, then mutates `app_version` to a marker via API, cold-relaunches the app (`relaunchApp`), and asserts via `pollUntil` that the app automatically re-syncs its real build `app_version` on the same device `id`.
    - `[DSB-PUSH-010]` Verifies the double-registration fix: fresh login creates **exactly 1** device record for the iPhone (not 2) with `device_type: "ios"` and non-empty `app_version`, and logging out via `DsbProfileScreen.logout()` removes that record from `GET /v1/notifications/uids/`.

---

<a id="crm-invites"></a>

## Mobile DSB (iOS) — CRM Invites Visibility & Acceptance (`tests/mobile/dsb/specs/crm-invites/`)

> Source of Truth: [Redmine #23537](https://redmine.eco-n-tech.co.uk/issues/23537)

### Run Commands

| Scenario / Suite                                                      | CLI Command                                                                                                                                                     |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full DSB CRM Invites UI suite with continuous single MP4 video (dev)  | `npm run run:tests -- dsb --env=dev --spec="tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts"`                                                   |
| Direct WDIO run with continuous single MP4 video (`TaskVideo/23537/`) | `TEST_ENV=dev npx wdio run ./config/wdio.dsb.conf.ts --spec="tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts"`                                  |
| Run single UI case by ID (`[DSB-INVUI-001]`)                          | `TEST_ENV=dev npx wdio run ./config/wdio.dsb.conf.ts --spec="tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts" --mochaOpts.grep="DSB-INVUI-001"` |

### Coverage Summary

- **`crm-invites.positive.spec.ts`** (`@dsb @regression @mutating @orders`, single continuous QuickTime H.264 MP4 recording across all 5 cases saved under `VIDEO_DIR/23537/`, default `TaskVideo/23537/`):
    - **`[DSB-INVUI-001]`** — 1-day CRM invite (`n+1`): tapping `Прийняти` confirms directly without opening calendar picker -> backend `status == "confirmed"` -> pulsing dots disappear.
    - **`[DSB-INVUI-002]`** — 1-day CRM invite (`n+1`) decline: tapping `Відмовитися` -> entering reason -> `Надіслати` -> backend `status == "rejected"` + `reject_reason` saved -> pulsing dots disappear.
    - **`[DSB-INVUI-003]`** — Multi-day CRM invite (`n+1..n+5`): tapping `Прийняти` opens `Оберіть дату і час змін/и` calendar picker -> selecting day & shift -> `Відгукнутись` -> backend `status == "confirmed"` with selected shift -> pulsing dots disappear.
    - **`[DSB-INVUI-004]`** — Multi-day CRM invite (`n+1..n+5`) decline: tapping `Відмовитися` -> entering reason -> `Надіслати` -> backend `status == "rejected"` -> pulsing dots disappear.
    - **`[DSB-INVUI-005]`** — Pulsing orange badge lifecycle: verifies pulsing orange dots appear on both `Завдання` tab and `Пропозиції вам` segment when an invite arrives, and disappear on both after declining/skipping (`Пропустити`).

---

<a id="order-card"></a>

## DSB iOS Order Card and Shift Selection (#23703)

### Run Commands

| Scenario         | DEV command                                                                                                                                                                      |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Order card suite | `TEST_ENV=dev npm run test:dsb -- --spec ./tests/mobile/dsb/specs/order-card/order-card.positive.spec.ts --spec ./tests/mobile/dsb/specs/order-card/order-card.negative.spec.ts` |

### Coverage Summary

[Redmine #23703](https://redmine.eco-n-tech.co.uk/issues/23703)

Tests check feed copy and order identity, the sticky rate, date and time selection, the counter, exact submitted shift IDs, empty selection, reselection after withdrawal, and invitation/Shift navigation. The iPhone 12 fallback for date controls is used only when the live build exposes those controls without accessibility labels.

---

<a id="promo-badges"></a>

## DSB iOS campaign badges

| Scope                 | Run command                                                                                                                                                                                                 |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| iPhone staging suite  | `TEST_ENV=staging npx wdio run ./config/wdio.dsb.conf.ts --spec tests/mobile/dsb/specs/promo-badges/promo-badges.positive.spec.ts --spec tests/mobile/dsb/specs/promo-badges/promo-badges.negative.spec.ts` |
| Disable and re-enable | `TEST_ENV=staging npx wdio run ./config/wdio.dsb.conf.ts --spec tests/mobile/dsb/specs/promo-badges/promo-badges.negative.spec.ts --mochaOpts.grep DSB-BADGE-006`                                           |

Covers issue [#23671](https://redmine.eco-n-tech.co.uk/issues/23671) on iOS. Seeds orders, invitations and campaigns through the staging API. Asserts the API tuple and checks the matching device card by company, category and start date. Captures screenshots for the visual portions of the text-length and promotion checks.

The active case reuses an existing active campaign at the configured test store and creates only a temporary order. Compare screenshots separately for clipping and placement.

---

<a id="smoke"></a>

## Mobile DSB (iOS) — Smoke (`tests/mobile/dsb/specs/smoke/`)

### Команди запуску

| Тест                                   | Команда                                                                                                                         |
| :------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------ |
| Запуск TestFlight-додатку DSB          | `npm run run:tests -- --env=dev --spec=tests/mobile/dsb/specs/smoke/app-launch.spec.ts`                                         |
| Кабінет виконавця (тестовий профіль 1) | `TEST_ENV=dev npx wdio run ./config/wdio.dsb.conf.ts --spec ./tests/mobile/dsb/specs/smoke/contractor-cabinet.positive.spec.ts` |
| Усі smoke-тести DSB                    | `npm run test:dsb:smoke`                                                                                                        |

### Що покриває

- **`app-launch.spec.ts`** (`[DSB-SMOKE-001]`): базовий запуск нативного iOS-додатку **До Справи Бізнес (DSB)** на реальному iPhone та перевірка рендеру UI-ієрархії.
- **`contractor-cabinet.positive.spec.ts`** (`[DSB-SMOKE-002]`): використовує наявний сеанс або входить через OTP тестового виконавця №1. Перевіряє вкладки завдань до та після холодного запуску, повертається в пошук і залишає сеанс відкритим. Не створює замовлень і не змінює запрошень. Запускати на тестовому iPhone зі збіркою для вибраного середовища.

---
