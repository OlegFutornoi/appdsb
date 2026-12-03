# DS CRM Order Search API Tests (`#23536`, `#23538`)

> **Source of Truth:** Redmine [#23536](https://redmine.eco-n-tech.co.uk/issues/23536) & [#23538](https://redmine.eco-n-tech.co.uk/issues/23538) (Release V22).

## Run Commands

| Scenario / Suite                               | Command                                                                                   |
| :--------------------------------------------- | :---------------------------------------------------------------------------------------- |
| All CRM Order Search tests on PROD (read-only) | `npm run run:tests -- api --env=prod --spec=tests/api/ds/order-search`                    |
| All CRM Order Search tests on Staging          | `npm run run:tests -- api --env=staging --spec=tests/api/ds/order-search`                 |
| Positive smoke only (`API-ORDERSEARCH-001`)    | `npm run run:tests -- api --env=prod --tag=@prod,@smoke --spec=tests/api/ds/order-search` |

## Coverage Summary

- **`order-search.positive.api.spec.ts`** (`@ds_crm_api @prod @regression @positive @prod_safe @orders`):
    - `[API-ORDERSEARCH-001]` (`@smoke`) CRM Agent searches `GET /v1/orders/order/?search=...` by order title, address (street/city), and real client company name.
    - `[API-ORDERSEARCH-002]` Verifies non-matching search returns `0` items and verifies Sales role search when `CRM_SALES_EMAIL`/`CRM_SALES_PASSWORD` are configured.
- **`order-search.negative.api.spec.ts`** (`@ds_crm_api @prod @regression @negative @boundary @security @prod_safe @orders`):
    - `[API-ORDERSEARCH-003]` Data-driven search BVA (empty, whitespace, 256-char, special chars, non-matching UUID) returns clean `200`/`400` without leaks; Contractor JWT is rejected (`401`/`403`).
