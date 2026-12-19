# DSB Tenant Admin Shift Control Web UI (`tests/web/dsb/crm/specs/shift-control/`)

> **Source of Truth:** Redmine [#23614](https://redmine.eco-n-tech.co.uk/issues/23614)

## Run Commands

| Scope / Scenario                         | Command                                                                                                                            |
| :--------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------- |
| Positive Shift Control Web suite (`dev`) | `npm run run:tests -- --env=dev --spec=tests/web/dsb/crm/specs/shift-control/shift-control.positive.web.spec.ts`                   |
| Negative Shift Control Web suite (`dev`) | `npm run run:tests -- --env=dev --spec=tests/web/dsb/crm/specs/shift-control/shift-control.negative.web.spec.ts`                   |
| All DSB CRM Web orders tests (`dev`)     | `npm run run:tests -- --env=dev --tag=@dsb_crm,@orders`                                                                            |
| Live CRM shift tabs                      | `npm run run:tests -- --env=prod --tag=@prod_safe --spec=tests/web/dsb/crm/specs/shift-control/shift-control.positive.web.spec.ts` |

## Coverage Summary

- **`shift-control.positive.web.spec.ts`** (`[DSBCRM-SHIFTCTRL-001]`–`[DSBCRM-SHIFTCTRL-003]`, `[DSBCRM-SHIFTCTRL-006]`): Sidebar navigation to `/shifts`, `Активні`/`Архівні` tab counts vs API, zero create-shift/order controls, `Фільтри` (`Не відпрацьовані`, `Очікують підтвердження`, `Очистити всі`), Shift Detail Drawer button states (`Підтвердити зміну` & `Відхилити` enabled, `Коригувати час` disabled) & pending deadline text, «Підтвердження зміни» modal approval flipping SVG crosses (`#CD0937`) to checkmarks (`#07A960`), custom worked time/break entry on `Start / no end` (`working`), and Drawer `Відхилити` (`compliance`) with dual UI+API persistence verification.
- **`shift-control.negative.web.spec.ts`** (`[DSBCRM-SHIFTCTRL-004]`–`[DSBCRM-SHIFTCTRL-005]`): Unauthenticated `/shifts` redirect to `/login` with zero data leak, and invalid modal time/break validation preserving `miss_work`.
