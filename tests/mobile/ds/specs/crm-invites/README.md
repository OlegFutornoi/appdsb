# DS CRM Invites Mobile iOS Tests (`#23535`)

## Run Commands

| Scenario / Suite                         | Command                                                                                                                                   |
| :--------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------- |
| Positive DS CRM Invites UI suite (`dev`) | `npm run run:tests -- ds --env=dev --spec=tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts`                                 |
| Negative DS CRM Invites UI suite (`dev`) | `npm run run:tests -- ds --env=dev --spec=tests/mobile/ds/specs/crm-invites/crm-invites.negative.spec.ts`                                 |
| Single case by ID (e.g. `DS-INVUI-001`)  | `npm run run:tests -- ds --env=dev --spec=tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts --mochaOpts.grep="DS-INVUI-001"` |

## Test Independence & API-First Seeding

Every test starts from a clean guest baseline (`ensureGuestBaseline`), deletes stale contractor data (`deleteByPhoneIfExists`), creates a fresh contractor + seeds **mixed regular scheduled orders** (dynamic current date + surrounding dates) AND **CRM personal invite order(s)** via API **before** logging into the DS iOS app, then verifies both UI behavior and CRM/Mobile API state, with guaranteed `CleanupRegistry` teardown in `afterEach`.

> **Build 1.8.0 (400) rule (`#126201`, `#126474`):** Only **1-shift** personal invites appear as a slot in `"Заплановані"`. **Multi-shift** invites (same-day 4-shift & multi-day) are removed from the calendar and remain only in `"Пропозиції вам"`, where tapping opens Vacancy Details to select & confirm shifts.

## Coverage Summary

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
