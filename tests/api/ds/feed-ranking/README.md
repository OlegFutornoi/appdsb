# DS Open Feed Ranking & Jooble Display API Tests (`#23514`, `#23440`, `#23538`)

> **Source of Truth:** Redmine [#23514](https://redmine.eco-n-tech.co.uk/issues/23514), [#23440](https://redmine.eco-n-tech.co.uk/issues/23440), & [#23538](https://redmine.eco-n-tech.co.uk/issues/23538) (Release V22).

## Run Commands

| Scenario / Suite                           | Command                                                                                   |
| :----------------------------------------- | :---------------------------------------------------------------------------------------- |
| All Feed Ranking tests on PROD (read-only) | `npm run run:tests -- api --env=prod --spec=tests/api/ds/feed-ranking`                    |
| All Feed Ranking tests on Staging          | `npm run run:tests -- api --env=staging --spec=tests/api/ds/feed-ranking`                 |
| Positive smoke only (`API-FEED-001`)       | `npm run run:tests -- api --env=prod --tag=@prod,@smoke --spec=tests/api/ds/feed-ranking` |

## Coverage Summary

- **`feed-ranking.positive.api.spec.ts`** (`@ds_api @prod @regression @positive @prod_safe @orders`):
    - `[API-FEED-001]` (`@smoke`) Validates `GET /v2/orders/order/open/` schema and asserts on PROD that all orders belonging to `FEED_DEPRIORITIZED_CLIENT_ID` (`eca648bf-92d0-429c-b430-6564d45b716c`) appear strictly after all non-ДоСправи orders.
    - `[API-FEED-002]` Verifies mapped Jooble/ДоСправи orders on PROD display real company names (`order_display_company_name`) and valid HTTPS logos or fallback placeholders.
- **`feed-ranking.negative.api.spec.ts`** (`@ds_api @prod @regression @negative @boundary @prod_safe @orders`):
    - `[API-FEED-003]` Data-driven query BVA (`limit=0/-1`, `offset=-1`, invalid `ordering`, empty & 256-char `search`) returns clean `200`/`400` without `500` or server info leaks.
