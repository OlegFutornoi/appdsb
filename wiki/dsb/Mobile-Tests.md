# Mobile iOS Tests — До Справи Бізнес (DSB)

> Auto-generated from `tests/mobile/dsb/specs/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Нативні UI-тести додатку До Справи Бізнес (`ua.com.dospravy.business.app`) на реальному iPhone (TestFlight).

## Зміст

- [`crm-invites`](#crm-invites)
- [`smoke`](#smoke)

---

<a id="crm-invites"></a>

## Mobile DSB (iOS) — CRM Invites Visibility & Acceptance (`tests/mobile/dsb/specs/crm-invites/`)

> Source of Truth: [Redmine #23537](https://redmine.eco-n-tech.co.uk/issues/23537)

### Run Commands

| Scenario / Suite                                                     | CLI Command                                                                                                                                                                                                             |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full DSB CRM Invites UI suite with continuous single MP4 video (dev) | `SAVE_SUITE_VIDEO_PATH="logs/videos/dsb-crm-invites.mp4" npm run run:tests -- dsb --env=dev --spec="tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts"`                                                   |
| Direct WDIO run with continuous single MP4 video (dev)               | `TEST_ENV=dev SAVE_SUITE_VIDEO_PATH="logs/videos/dsb-crm-invites.mp4" npx wdio run ./config/wdio.dsb.conf.ts --spec="tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts"`                                  |
| Run single UI case by ID (`[DSB-INVUI-001]`)                         | `TEST_ENV=dev SAVE_SUITE_VIDEO_PATH="logs/videos/dsb-crm-invites.mp4" npx wdio run ./config/wdio.dsb.conf.ts --spec="tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts" --mochaOpts.grep="DSB-INVUI-001"` |

### Coverage Summary

- **`crm-invites.positive.spec.ts`** (`@dsb @regression @positive @mutating @orders`, single continuous QuickTime H.264 MP4 recording across all cases via `SAVE_SUITE_VIDEO_PATH`):
    - **`[DSB-INVUI-001]`** — 1-shift CRM invite: verifies orange pulsing dot on `Завдання` tab and `Пропозиції вам` segment -> `Заплановані` calendar renders highlighted invite slot (`Обране для тебе`, time range, `Відмовитися`, `Прийняти`) -> tapping `Прийняти` confirms directly without opening shift picker -> real backend status transitions to `confirmed` -> pulsing dots disappear.
    - **`[DSB-INVUI-002]`** — 2-shift CRM invite: verifies pulsing badges and calendar invite slot -> tapping `Прийняти` opens multi-shift details picker -> selecting a shift and confirming updates real backend status to `confirmed` with the selected shift -> pulsing dots disappear.
    - **`[DSB-INVUI-003]`** — Decline CRM invite from calendar slot: verifies pulsing badges and calendar invite slot -> tapping `Відмовитися` updates real backend status to `rejected` -> pulsing dots disappear.

---

<a id="smoke"></a>

## Mobile DSB (iOS) — Smoke (`tests/mobile/dsb/specs/smoke/`)

### Команди запуску

| Тест                          | Команда                                                                                 |
| :---------------------------- | :-------------------------------------------------------------------------------------- |
| Запуск TestFlight-додатку DSB | `npm run run:tests -- --env=dev --spec=tests/mobile/dsb/specs/smoke/app-launch.spec.ts` |
| Усі smoke-тести DSB           | `npm run test:dsb:smoke`                                                                |

### Що покриває

- **`app-launch.spec.ts`** (`[DSB-SMOKE-001]`): базовий запуск нативного iOS-додатку **До Справи Бізнес (DSB)** на реальному iPhone та перевірка рендеру UI-ієрархії.

---
