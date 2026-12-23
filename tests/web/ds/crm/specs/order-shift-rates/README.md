# DS CRM — Order Shift Rates (#23603)

## Run Commands

| Scenario                           | Command                                                                                                                    |
| :--------------------------------- | :------------------------------------------------------------------------------------------------------------------------- |
| Full CRM shift rates suite (`dev`) | `TEST_ENV=dev npx playwright test tests/web/ds/crm/specs/order-shift-rates --workers=1`                                    |
| Positive suite only (`dev`)        | `TEST_ENV=dev npx playwright test tests/web/ds/crm/specs/order-shift-rates/crmShiftRates.positive.web.spec.ts --workers=1` |
| Negative & boundary suite (`dev`)  | `TEST_ENV=dev npx playwright test tests/web/ds/crm/specs/order-shift-rates/crmShiftRates.negative.web.spec.ts --workers=1` |
| Smoke pilot (`CRM-SHIFTRATE-001`)  | `TEST_ENV=dev npx playwright test tests/web/ds/crm/specs/order-shift-rates -g "CRM-SHIFTRATE-001"`                         |

## Coverage Summary

- **Source of Truth:** [Redmine #23603](https://redmine.eco-n-tech.co.uk/issues/23603)
- `crmShiftRates.positive.web.spec.ts`:
    - `[CRM-SHIFTRATE-001]` Desktop (`1440×900`) «Оплата» renders per-interval rates for multi-rate `D1` and single-rate `D2`.
    - `[CRM-SHIFTRATE-002]` Mobile (`390×844`) «Оплата» renders identical intervals without horizontal overflow.
    - `[CRM-SHIFTRATE-003]` Editing an interval rate sends `shift_cost` in `PATCH` for all shifts of that interval (`D1` & `D3`) and persists in backend.
    - `[CRM-SHIFTRATE-004]` Adding a new shift time adds a new interval rate input and persists; `Скасувати` reverts edits without firing `PATCH`.
    - `[CRM-SHIFTRATE-005]` CRM Sidebar (desktop + mobile) shows rate range (`D1`) and single rate (`D2`); Premoderation (`/orders`) shows `D5` rate without sorting.
- `crmShiftRates.negative.web.spec.ts`:
    - `[CRM-SHIFTRATE-006]` BVA rate validation: `1` and `9999` succeed; `10000`, `200.5`, `abc`, `0` are rejected or block `PATCH`.
    - `[CRM-SHIFTRATE-007]` Empty rate on a newly added shift interval blocks `PATCH` and leaves DB unchanged.
    - `[CRM-SHIFTRATE-008]` Unauthenticated guest redirects from `/activeOrders` to `/login`; XSS payload in search does not execute.
