# DS CRM Invites ("Запрошені") Mobile UI Tests (`#23535`)

## Run Commands

| Scenario / Suite                                                       | Command                                                                                                                                                        |
| :--------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full DS CRM Invites UI suite with continuous video (`staging` / `dev`) | `SAVE_SUITE_VIDEO_PATH=logs/videos/ds-crm-invites.mp4 npm run run:tests -- ds --env=dev --spec=tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts` |

## Coverage Summary

- **`crm-invites.positive.spec.ts`** (`[DS-INVUI-001..003]`, `@ds`, `@regression`, `@positive`, `@mutating`, `@orders`):
    - `[DS-INVUI-001]` 1-shift CRM invite (tomorrow): pulsing badges, `"Запрошені"` tab, direct accept.
    - `[DS-INVUI-002]` 4-shift CRM invite (tomorrow, same day): pulsing badges, `"Запрошені"` tab, accept opens shift selection list.
    - `[DS-INVUI-003]` Interaction clears pulsing badges on both `Завдання` bottom tab and `"Запрошені"` tab.
