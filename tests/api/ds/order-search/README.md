# DS CRM Order Search API Tests (`#23536`, `#23538`, `#23585`)

> **Source of Truth:** Redmine [#23536](https://redmine.eco-n-tech.co.uk/issues/23536), [#23538](https://redmine.eco-n-tech.co.uk/issues/23538), & [#23585](https://redmine.eco-n-tech.co.uk/issues/23585).

## Run Commands

| Scenario / Suite                                      | Command                                                                                   |
| :---------------------------------------------------- | :---------------------------------------------------------------------------------------- |
| All CRM Order Search tests on Dev (incl. `@mutating`) | `npm run run:tests -- api --env=dev --spec=tests/api/ds/order-search`                     |
| All CRM Order Search tests on Staging                 | `npm run run:tests -- api --env=staging --spec=tests/api/ds/order-search`                 |
| PROD-safe read-only suite (`@prod`)                   | `npm run run:tests -- api --env=prod --spec=tests/api/ds/order-search`                    |
| Positive smoke only (`API-ORDERSEARCH-001`)           | `npm run run:tests -- api --env=prod --tag=@prod,@smoke --spec=tests/api/ds/order-search` |

## Coverage Summary

- **`order-search.positive.api.spec.ts`**:
    - `[API-ORDERSEARCH-001]` (`@prod @prod_safe @smoke`) CRM Agent searches `GET /v1/orders/order/?search=...` by order title, address (street/city), and `client.name` — verifies **both Recall and Precision** (every returned order matches the query).
    - `[API-ORDERSEARCH-002]` (`@prod @prod_safe`) Non-matching search returns `0` items + Sales role search (recall & precision) when configured.
    - `[API-ORDERSEARCH-004]` (`@prod @prod_safe`) Case-insensitive, substring, whitespace-trimmed, multi-word search, pagination offset consistency (`offset=0` vs `offset=2`), and combined `search` + `status` filter.
    - `[API-ORDERSEARCH-005]` (`@mutating`, non-`@prod`) Deterministic field isolation: seeds an order with disjoint unique tokens (`AqaTitle*`, `AqaStreet*`, `AqaCity*`) + HR company name, proves independent exact indexing per field, and cleans up via `CleanupRegistry`.
    - `[API-ORDERSEARCH-007]` (`@prod @prod_safe`) Combined `search + is_open=true + status` (`active`, `archived`, multi-status `active`+`paused`, and `date_end_from`/`date_end_to`) strict AND recall & precision (`#23585`).
    - `[API-ORDERSEARCH-008]` (`@mutating`, non-`@prod`) Deterministic `#23585` guard: seeds 3 orders sharing one unique token with `is_open=true` in `active`, `paused`, and `cancelled` statuses and verifies strict per-status isolation.
- **`order-search.negative.api.spec.ts`**:
    - `[API-ORDERSEARCH-003]` (`@prod @prod_safe`) Safe BVA (empty, whitespace, 1-char, 256/512-char, non-matching UUID), AuthN (`401` on missing/malformed JWT), and Contractor JWT role-scoping (no `5xx`, no leaks, no draft/deleted/archived CRM orders).
    - `[API-ORDERSEARCH-006]` (`@mutating`, non-`@prod`) Security & filter-bypass checks: SQLi, XSS, special chars must return `0` results; LIKE wildcards (`%`, `_`) must never match orders without literal `%`/`_`; invalid pagination returns clean `200`/`400` without leaks.
    - `[API-ORDERSEARCH-009]` (`@prod @prod_safe`) Filter BVA combined with `search`: invalid `status` enum, invalid `is_open` boolean, malformed/inverted/future `date_end_from`/`date_end_to` return clean `200`/`400` without `5xx` or server info leaks (`#23585`).
