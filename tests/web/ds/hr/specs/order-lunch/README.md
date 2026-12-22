# DS HR Order Lunch

## Run Commands

| Scenario                  | Command                                                                                                                                                 |
| :------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Schedule selection on dev | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts --project=hr tests/web/ds/hr/specs/order-lunch/order-lunch.positive.web.spec.ts` |

## Coverage Summary

HR-LUNCH-007 checks the schedule lunch selector and paid-lunch label. The saved-address fixture supplies setup data for navigation. The form is not submitted.
