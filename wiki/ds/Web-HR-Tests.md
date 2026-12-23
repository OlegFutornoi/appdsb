# Web Tests — DS HR Cabinet

> Auto-generated from `tests/web/ds/hr/specs/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Playwright Web UI тести DS HR / Бізнес-порталу.

## Зміст

- [`order-address-tab`](#order-address-tab)
- [`order-cancel-guard`](#order-cancel-guard)
- [`order-criteria`](#order-criteria)
- [`order-lunch`](#order-lunch)
- [`order-security`](#order-security)
- [`order-shift-rates`](#order-shift-rates)

---

<a id="order-address-tab"></a>

## DS HR Order Address Default Tab Web UI (`#23685`)

> **Source of Truth:** [Redmine #23685](https://redmine.eco-n-tech.co.uk/issues/23685)

### Run Commands

| Scope                                  | Command                                                                                                                                                               |
| :------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Normal run (exclude known FE bugs)     | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=hr --grep-invert @known_bug tests/web/ds/hr/specs/order-address-tab/`              |
| Known FE bugs only (re-test after fix) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=hr --grep @known_bug tests/web/ds/hr/specs/order-address-tab/`                     |
| All order-address-tab Web tests (dev)  | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=hr tests/web/ds/hr/specs/order-address-tab/`                                       |
| Positive & boundary spec only          | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=hr tests/web/ds/hr/specs/order-address-tab/order-address-tab.positive.web.spec.ts` |
| Negative & security spec only          | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=hr tests/web/ds/hr/specs/order-address-tab/order-address-tab.negative.web.spec.ts` |
| Tag filter (`@ds_hr`, `@prod_safe`)    | `npm run run:tests -- --env=dev --tag=@ds_hr,@orders`                                                                                                                 |

### Coverage Summary

- **`order-address-tab.positive.web.spec.ts`**:
    - `[HR-ADDRTAB-001]` Live `dev` HR company (`0` saved addresses, `5` archived orders): validates `GET /v1/orders/external/addresses/` Zod v4 schema and asserts `Ввести нову` is first and selected.
    - `[HR-ADDRTAB-002]` `D2` (`0` orders, `0` addresses): asserts `Ввести нову` is first and selected and `Завантажити список` is disabled.
    - `[HR-ADDRTAB-003]` `D3` (`2` orders, `2` saved addresses): asserts `Обрати збережену` is first and selected with `Збережені локації` rendered.
    - `[HR-ADDRTAB-004]` `D4` (archive orders, `0` addresses): asserts `Ввести нову` defaults first and manual switch to `Обрати збережену` works cleanly.
    - `[HR-ADDRTAB-005]` `D5` (`0` orders, `1` saved address): asserts `Обрати збережену` is first and selected.
    - `[HR-ADDRTAB-006]` Manual round-trip switching between `Обрати збережену` and `Ввести нову` updates active tab without runtime errors.
- **`order-address-tab.negative.web.spec.ts`**:
    - `[HR-ADDRTAB-007]` Addresses API `500` error falls back cleanly to `Ввести нову` with zero uncaught page errors _(known FE bug: currently keeps `Обрати збережену` first)_.
    - `[HR-ADDRTAB-008]` Addresses API network abort falls back cleanly to `Ввести нову` with zero uncaught page errors _(known FE bug: currently keeps `Обрати збережену` first)_.
    - `[HR-ADDRTAB-009]` Boundary `{ count: 1, results: [] }` mismatch falls back cleanly to `Ввести нову` _(known FE bug: currently checks `count > 0` instead of `results.length > 0`)_.
    - `[HR-ADDRTAB-010]` Unauthenticated `/order/:id` displays guest auth modal with zero address API leaks.

---

<a id="order-cancel-guard"></a>

## Order Cancel & Live Shift Visibility (DS HR Web)

> **Source of Truth:** Redmine [#23615](https://redmine.eco-n-tech.co.uk/issues/23615)

### Run Commands

| Scope / Case             | Command                                                                                                                          |
| :----------------------- | :------------------------------------------------------------------------------------------------------------------------------- |
| Full HR Web spec (`dev`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=hr tests/web/ds/hr/specs/order-cancel-guard/` |

### Coverage Summary

- **`order-cancel-guard.positive.web.spec.ts`** (`[HR-ORDERCANCEL-001]`): Hybrid API+UI verification (`Б7`) that a `cancelled` order containing a live `working` contractor shift remains accessible and renders in HR Web UI with zero runtime/API errors.

---

<a id="order-criteria"></a>

## DS HR WorkSpace Order Criteria Web UI (`#23553`)

> **Source of Truth:** [Redmine #23553](https://redmine.eco-n-tech.co.uk/issues/23553)

### Run Commands

| Scope                                 | Command                                                                                                                                                         |
| :------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| All HR order criteria Web tests (dev) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=hr tests/web/ds/hr/specs/order-criteria/`                                    |
| Positive UI spec only                 | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=hr tests/web/ds/hr/specs/order-criteria/order-criteria.positive.web.spec.ts` |
| Negative & security UI spec only      | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=hr tests/web/ds/hr/specs/order-criteria/order-criteria.negative.web.spec.ts` |
| Staging run                           | `npm run run:tests -- --env=staging --tag=@ds_hr,@orders`                                                                                                       |

### Coverage Summary

- **`order-criteria.positive.web.spec.ts`**:
    - `[HR-CRITERIA-001]` Logs into HR WorkSpace, captures live BE dictionaries (`order-advantages`, `key-requirements`, `expirience-requirements`), verifies Step 2 (`Переваги замовлення`) renders `З проживанням`, `З бронюванням`, `Нічні зміни`, `На вихідні`, `Робота для підлітків` and Step 3 renders `Своє авто` (`Ключові вимоги`) and `Без досвіду` (`Досвід`) with interactive selection and zero runtime/console/API errors.
- **`order-criteria.negative.web.spec.ts`**:
    - `[HR-CRITERIA-002]` Verifies unauthenticated `/workspace` redirects to `/login` and never exposes criteria controls or dictionary responses.

---

<a id="order-lunch"></a>

## DS HR Order Lunch

### Run Commands

| Scenario                  | Command                                                                                                                                                 |
| :------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Schedule selection on dev | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts --project=hr tests/web/ds/hr/specs/order-lunch/order-lunch.positive.web.spec.ts` |

### Coverage Summary

HR-LUNCH-007 checks the schedule lunch selector and paid-lunch label. The saved-address fixture supplies setup data for navigation. The form is not submitted.

---

<a id="order-security"></a>

## DS HR Order Creation Security Check Web UI Tests (`#23557`, `#23556`)

> **Source of Truth:** Redmine [#23557](https://redmine.eco-n-tech.co.uk/issues/23557) & [#23556](https://redmine.eco-n-tech.co.uk/issues/23556) (`BUSINESS_WEB_URL` Create Order Step 2 security fields).

### Run Commands

| Scenario / Suite                                           | Command                                                                                                          |
| :--------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------- |
| All HR Order Security Web tests on Dev (incl. `@mutating`) | `npm run run:tests -- --env=dev --spec=tests/web/ds/hr/specs/order-security`                                     |
| All HR Order Security Web tests on Staging                 | `npm run run:tests -- --env=staging --spec=tests/web/ds/hr/specs/order-security`                                 |
| Read-only negative/security guard on Dev (`@prod_safe`)    | `npm run run:tests -- --env=dev --spec=tests/web/ds/hr/specs/order-security/order-security.negative.web.spec.ts` |

### Coverage Summary

- **`order-security.positive.web.spec.ts`**:
    - `[HR-SECCHECK-001]` (`@mutating @smoke`, non-`@prod`) Seeds known security values on the HR company via API, logs in to HR Web via Phone/OTP, opens Create Order Step 2, verifies `GET /v1/companies/company/external/{hrUserId}/` prefills `#is_security_check_required`, `#security_name`, and `#security_contact`, verifies per-order override inputs, and restores the original company snapshot in `finally`.
- **`order-security.negative.web.spec.ts`**:
    - `[HR-SECCHECK-002]` (`@prod_safe @security`, non-`@prod` until Release V23 deploys) Verifies unauthenticated `/workspace` redirects to `/login` without leaking external company bootstrap data, and authenticated HR Step 2 security fields match the live bootstrap API with zero runtime errors.

---

<a id="order-shift-rates"></a>

## DS Business HR — Order Shift Rates (#23603)

### Run Commands

| Scenario                          | Command                                                                                                                  |
| :-------------------------------- | :----------------------------------------------------------------------------------------------------------------------- |
| Full HR shift rates suite (`dev`) | `TEST_ENV=dev npx playwright test tests/web/ds/hr/specs/order-shift-rates --workers=1`                                   |
| Positive suite only (`dev`)       | `TEST_ENV=dev npx playwright test tests/web/ds/hr/specs/order-shift-rates/hrShiftRates.positive.web.spec.ts --workers=1` |
| Negative & boundary suite (`dev`) | `TEST_ENV=dev npx playwright test tests/web/ds/hr/specs/order-shift-rates/hrShiftRates.negative.web.spec.ts --workers=1` |
| Smoke pilot (`HR-SHIFTRATE-001`)  | `TEST_ENV=dev npx playwright test tests/web/ds/hr/specs/order-shift-rates -g "HR-SHIFTRATE-001"`                         |

### Coverage Summary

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

---
