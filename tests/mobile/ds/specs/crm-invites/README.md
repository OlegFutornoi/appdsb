# DS CRM Invites ("Запрошені") Mobile UI Tests (`#23535`)

## Run Commands

| Scenario / Suite                                                       | Command                                                                                                                                                        |
| :--------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full DS CRM Invites UI suite with continuous video (`staging` / `dev`) | `SAVE_SUITE_VIDEO_PATH=logs/videos/ds-crm-invites.mp4 npm run run:tests -- ds --env=dev --spec=tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts` |

## Test Independence (per-test contractor lifecycle)

DS contractors are deleted after each test, so every test runs through `DsContractorSession` (`shared/helpers/dsContractorSession.ts`): relaunch -> pass onboarding **only if shown** -> UI logout if stale session -> delete contractor by phone -> real UI registration -> test -> UI logout -> delete contractor. Any test can be run alone via `--mochaOpts.grep="DS-INVUI-00N"`.

## Coverage Summary

- **`crm-invites.positive.spec.ts`** (`[DS-INVUI-001..006]`, `@ds`, `@regression`, `@positive`, `@mutating`, `@orders`):
    - `[DS-INVUI-001]` 1-shift CRM invite (`n+1`): pulsing badges, `"Запрошені"` tab, direct accept, badges cleared.
    - `[DS-INVUI-002]` 4-shift same-day CRM invite (`n+1`): pulsing badges, `"Запрошені"` tab, accept opens shift selection list, badges cleared.
    - `[DS-INVUI-003]` 1-day CRM invite (`n+1`): decline flow (`"Відмовитися"` -> reason -> `"Надіслати"`), backend `rejected`, badges cleared.
    - `[DS-INVUI-004]` Multi-day CRM invite (`n+1..n+5`): accept opens shift picker, select day & shift -> confirm, badges cleared.
    - `[DS-INVUI-005]` Multi-day CRM invite (`n+1..n+5`): decline flow (`"Відмовитися"` -> reason -> `"Надіслати"`), backend `rejected`, badges cleared.
    - `[DS-INVUI-006]` Pulsing orange badges lifecycle: appear on new invite (`Завдання` + `"Запрошені"`) and disappear when skipped/dismissed.
