# DS CRM Shift Queue Demo E2E Tests (`#23595`)

> **Source of Truth:** Redmine [#23595](https://redmine.eco-n-tech.co.uk/issues/23595).

## Run Commands

| Scope / Scenario                                        | Command                                                                                                                                              |
| :------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------- |
| Headed Demo E2E with video (`dev`, `[CRM-QUEUE-001]`)   | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/ds/crm/specs/shift-queue/ --headed --repeat-each=1` |
| Headless Demo E2E with video (`dev`, `[CRM-QUEUE-001]`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/ds/crm/specs/shift-queue/ --repeat-each=1`          |

## Coverage Summary

- **`shift-queue.positive.web.spec.ts`** (`@ds_crm @mutating @smoke @positive @orders`, Hybrid API+UI, `video: 'on'`):
    - `[CRM-QUEUE-001]` End-to-end recordable demo of the «Черга на зміну» tab: disabled tab on empty queue (`D3`), active tab showing exactly 2/4 shifts (`1/1` & `0/1`, excluding decoys) on `D2`, confirmed badge + disabled «Підтвердити» guard on full shift, real overlap warning icon on `B` (`D3`), confirming `A` on `0/1` (`PATCH` `200`, backend `assigned`), refusing `B` on `09:00–13:00` (`PATCH` `200`, shift leaves queue, backend `refused`), and zero runtime/console/API errors.
