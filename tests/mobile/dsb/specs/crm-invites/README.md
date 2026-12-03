# Mobile DSB (iOS) — CRM Invites Visibility & Acceptance (`tests/mobile/dsb/specs/crm-invites/`)

> Source of Truth: [Redmine #23537](https://redmine.eco-n-tech.co.uk/issues/23537)

## Run Commands

| Scenario / Suite                                                      | CLI Command                                                                                                                                                     |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full DSB CRM Invites UI suite with continuous single MP4 video (dev)  | `npm run run:tests -- dsb --env=dev --spec="tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts"`                                                   |
| Direct WDIO run with continuous single MP4 video (`TaskVideo/23537/`) | `TEST_ENV=dev npx wdio run ./config/wdio.dsb.conf.ts --spec="tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts"`                                  |
| Run single UI case by ID (`[DSB-INVUI-001]`)                          | `TEST_ENV=dev npx wdio run ./config/wdio.dsb.conf.ts --spec="tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts" --mochaOpts.grep="DSB-INVUI-001"` |

## Coverage Summary

- **`crm-invites.positive.spec.ts`** (`@dsb @regression @mutating @orders`, single continuous QuickTime H.264 MP4 recording across all 5 cases saved under `VIDEO_DIR/23537/`, default `TaskVideo/23537/`):
    - **`[DSB-INVUI-001]`** — 1-day CRM invite (`n+1`): tapping `Прийняти` confirms directly without opening calendar picker -> backend `status == "confirmed"` -> pulsing dots disappear.
    - **`[DSB-INVUI-002]`** — 1-day CRM invite (`n+1`) decline: tapping `Відмовитися` -> entering reason -> `Надіслати` -> backend `status == "rejected"` + `reject_reason` saved -> pulsing dots disappear.
    - **`[DSB-INVUI-003]`** — Multi-day CRM invite (`n+1..n+5`): tapping `Прийняти` opens `Оберіть дату і час змін/и` calendar picker -> selecting day & shift -> `Відгукнутись` -> backend `status == "confirmed"` with selected shift -> pulsing dots disappear.
    - **`[DSB-INVUI-004]`** — Multi-day CRM invite (`n+1..n+5`) decline: tapping `Відмовитися` -> entering reason -> `Надіслати` -> backend `status == "rejected"` -> pulsing dots disappear.
    - **`[DSB-INVUI-005]`** — Pulsing orange badge lifecycle: verifies pulsing orange dots appear on both `Завдання` tab and `Пропозиції вам` segment when an invite arrives, and disappear on both after declining/skipping (`Пропустити`).
