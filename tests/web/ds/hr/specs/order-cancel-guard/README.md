# Order Cancel & Live Shift Visibility (DS HR Web)

> **Source of Truth:** Redmine [#23615](https://redmine.eco-n-tech.co.uk/issues/23615)

## Run Commands

| Scope / Case             | Command                                                                                                                          |
| :----------------------- | :------------------------------------------------------------------------------------------------------------------------------- |
| Full HR Web spec (`dev`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=hr tests/web/ds/hr/specs/order-cancel-guard/` |

## Coverage Summary

- **`order-cancel-guard.positive.web.spec.ts`** (`[HR-ORDERCANCEL-001]`): Hybrid API+UI verification (`Б7`) that a `cancelled` order containing a live `working` contractor shift remains accessible and renders in HR Web UI with zero runtime/API errors.
