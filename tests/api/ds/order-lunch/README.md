# DS Order Lunch API

## Run Commands

| Scenario                                 | Command                                                                                                                                     |
| :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------ |
| Current contract and security suite, dev | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts --project=api tests/api/ds/order-lunch/ --grep-invert API-LUNCH-007` |
| Paid lunch persistence, dev              | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts --project=api tests/api/ds/order-lunch/ --grep API-LUNCH-002`        |
| Authentication checks                    | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts --project=api tests/api/ds/order-lunch/ --grep API-LUNCH-011`        |

## Coverage Summary

Redmine [#23601](https://redmine.eco-n-tech.co.uk/issues/23601) and [#23602](https://redmine.eco-n-tech.co.uk/issues/23602).

- API-LUNCH-001/002 cover default, unpaid and paid values across creation and order details.
- API-LUNCH-003/004 cover API duration boundaries, cloning and editing.
- API-LUNCH-005/006 compare automatic activation against single-field changes.
- API-LUNCH-008 checks that invalid PATCH values are rejected without changing the order. API-LUNCH-010 checks invalid duration and boolean inputs on POST. API-LUNCH-011–014 cover authentication, authorization, mass assignment and malformed input.
- API-LUNCH-007 retains a historical shift-cost assertion pending the clarification recorded in the task plan.
