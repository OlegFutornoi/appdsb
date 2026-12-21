# DS HR Order Address Default Tab Web UI (`#23685`)

> **Source of Truth:** [Redmine #23685](https://redmine.eco-n-tech.co.uk/issues/23685)

## Run Commands

| Scope                                  | Command                                                                                                                                                               |
| :------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Normal run (exclude known FE bugs)     | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=hr --grep-invert @known_bug tests/web/ds/hr/specs/order-address-tab/`              |
| Known FE bugs only (re-test after fix) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=hr --grep @known_bug tests/web/ds/hr/specs/order-address-tab/`                     |
| All order-address-tab Web tests (dev)  | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=hr tests/web/ds/hr/specs/order-address-tab/`                                       |
| Positive & boundary spec only          | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=hr tests/web/ds/hr/specs/order-address-tab/order-address-tab.positive.web.spec.ts` |
| Negative & security spec only          | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=hr tests/web/ds/hr/specs/order-address-tab/order-address-tab.negative.web.spec.ts` |
| Tag filter (`@ds_hr`, `@prod_safe`)    | `npm run run:tests -- --env=dev --tag=@ds_hr,@orders`                                                                                                                 |

## Coverage Summary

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
