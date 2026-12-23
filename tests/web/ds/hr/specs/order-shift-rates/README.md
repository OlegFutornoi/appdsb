# DS Business HR — Order Shift Rates (#23603)

## Run Commands

| Scenario                          | Command                                                                                                                  |
| :-------------------------------- | :----------------------------------------------------------------------------------------------------------------------- |
| Full HR shift rates suite (`dev`) | `TEST_ENV=dev npx playwright test tests/web/ds/hr/specs/order-shift-rates --workers=1`                                   |
| Positive suite only (`dev`)       | `TEST_ENV=dev npx playwright test tests/web/ds/hr/specs/order-shift-rates/hrShiftRates.positive.web.spec.ts --workers=1` |
| Negative & boundary suite (`dev`) | `TEST_ENV=dev npx playwright test tests/web/ds/hr/specs/order-shift-rates/hrShiftRates.negative.web.spec.ts --workers=1` |
| Smoke pilot (`HR-SHIFTRATE-001`)  | `TEST_ENV=dev npx playwright test tests/web/ds/hr/specs/order-shift-rates -g "HR-SHIFTRATE-001"`                         |

## Coverage Summary

- **Source of Truth:** [Redmine #23603](https://redmine.eco-n-tech.co.uk/issues/23603)
- `hrShiftRates.positive.web.spec.ts`:
    - `[HR-SHIFTRATE-001]` Step 5 removes global rate, renders per-shift rate inputs and day/night icons.
    - `[HR-SHIFTRATE-002]` Review step edits shift rate, sends `order.hourly_rate = min` + per-shift rates in `POST` and verifies backend persistence.
    - `[HR-SHIFTRATE-003]` Same shift time (`09:00–17:00`) with different rates (`210` vs `310`) remains separate on Repeat.
    - `[HR-SHIFTRATE-004]` Order Details show per-shift rate & `Нічна зміна` badge; Repeat preserves `shift_cost` and falls back to `order.hourly_rate` when `shift_cost = 0`.
    - `[HR-SHIFTRATE-005]` HR Workspace `Варт./год` column has no sorting and renders order rates (`D1`, `D2`).
- `hrShiftRates.negative.web.spec.ts`:
    - `[HR-SHIFTRATE-006]` Exact `03:00` night boundary matrix (`22:00–03:00` & `08:00–20:00` day; `03:00–15:00` & `20:00–07:00` night).
    - `[HR-SHIFTRATE-007]` Empty / `0` rate blocks advancing from Step 5 with zero runtime errors.
    - `[HR-SHIFTRATE-008]` Unauthenticated guest redirect from `/workspace` to `/login` with zero data leak.
