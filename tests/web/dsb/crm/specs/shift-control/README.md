# DSB Tenant Admin Shift Control Web UI (`tests/web/dsb/crm/specs/shift-control/`)

> **Source of Truth:** Redmine [#23614](https://redmine.eco-n-tech.co.uk/issues/23614)

## Run Commands

| Scope / Scenario                         | Command                                                                                                          |
| :--------------------------------------- | :--------------------------------------------------------------------------------------------------------------- |
| Positive Shift Control Web suite (`dev`) | `npm run run:tests -- --env=dev --spec=tests/web/dsb/crm/specs/shift-control/shift-control.positive.web.spec.ts` |
| Negative Shift Control Web suite (`dev`) | `npm run run:tests -- --env=dev --spec=tests/web/dsb/crm/specs/shift-control/shift-control.negative.web.spec.ts` |
| All DSB CRM Web orders tests (`dev`)     | `npm run run:tests -- --env=dev --tag=@dsb_crm,@orders`                                                          |

## Coverage Summary

- **`shift-control.positive.web.spec.ts`** (`[DSBCRM-SHIFTCTRL-001]`–`[DSBCRM-SHIFTCTRL-003]`): Sidebar navigation to `/shifts`, `Активні`/`Архівні` tab counts vs API, zero create-shift/order controls, `Фільтри` (`Не відпрацьовані`, `Очікують підтвердження`, `Очистити всі`), expanded row button states & deadline text, and full «Підтвердження зміни» modal submission with dual UI+API verification.
- **`shift-control.negative.web.spec.ts`** (`[DSBCRM-SHIFTCTRL-004]`–`[DSBCRM-SHIFTCTRL-005]`): Unauthenticated `/shifts` redirect to `/login` with zero data leak, and invalid modal time/break validation preserving `miss_work`.
