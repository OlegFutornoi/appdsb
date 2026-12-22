# DS CRM Order Lunch

## Run Commands

| Scenario           | Command                                                                                                                                                   |
| :----------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lunch details, dev | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts --project=crm tests/web/ds/crm/specs/order-lunch/order-lunch.positive.web.spec.ts` |

## Coverage Summary

CRM-LUNCH-001 edits a seeded order and checks the PATCH payload and stored fields. CRM-LUNCH-003 seeds three orders through API and checks lunch details on desktop and mobile viewports.
