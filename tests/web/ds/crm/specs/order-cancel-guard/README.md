# Order Cancel & Worked-Shift Guard (DS CRM Web)

> **Source of Truth:** Redmine [#23615](https://redmine.eco-n-tech.co.uk/issues/23615)

## Run Commands

| Scope / Case                              | Command                                                                                                                                                                   |
| :---------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Full CRM Web feature suite (`dev`)        | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/ds/crm/specs/order-cancel-guard/`                                        |
| Negative V1 delete guard (`001`)          | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/ds/crm/specs/order-cancel-guard/order-cancel-guard.negative.web.spec.ts` |
| Positive B7 live-shift visibility (`002`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/ds/crm/specs/order-cancel-guard/order-cancel-guard.positive.web.spec.ts` |

## Coverage Summary

- **`order-cancel-guard.negative.web.spec.ts`** (`[CRM-ORDERCANCEL-001]`): Hybrid API+UI verification (`V1`) that removing a protected `agreed` shift in CRM edit UI rejects with HTTP `400`, displays an error notification, preserves the shift, and triggers zero runtime errors.
- **`order-cancel-guard.positive.web.spec.ts`** (`[CRM-ORDERCANCEL-002]`): Hybrid API+UI verification (`B7`) that cancelling an order containing a live `working` contractor shift in CRM Web UI preserves the shift with zero uncaught runtime/API errors.
