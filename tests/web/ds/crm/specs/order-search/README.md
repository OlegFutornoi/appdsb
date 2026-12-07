# DS CRM Order Search & Filters Web UI Tests (`#23585`, `#23536`)

> **Source of Truth:** Redmine [#23585](https://redmine.eco-n-tech.co.uk/issues/23585) & [#23536](https://redmine.eco-n-tech.co.uk/issues/23536).

## Run Commands

| Scenario / Suite                                          | Command                                                                                         |
| :-------------------------------------------------------- | :---------------------------------------------------------------------------------------------- |
| All CRM Order Search Web tests on Dev (incl. `@mutating`) | `npm run run:tests -- --env=dev --spec=tests/web/ds/crm/specs/order-search`                     |
| All CRM Order Search Web tests on Staging                 | `npm run run:tests -- --env=staging --spec=tests/web/ds/crm/specs/order-search`                 |
| PROD-safe read-only suite (`@prod`)                       | `npm run run:tests -- --env=prod --spec=tests/web/ds/crm/specs/order-search`                    |
| Positive smoke only (`CRM-ORDERSEARCH-001`)               | `npm run run:tests -- --env=prod --tag=@prod,@smoke --spec=tests/web/ds/crm/specs/order-search` |

## Coverage Summary

- **`order-search.positive.web.spec.ts`**:
    - `[CRM-ORDERSEARCH-001]` (`@prod @prod_safe @smoke`) Verifies default `Активні` filter + search by title and company sends `is_open=true&status=active&search=...`, returns only `active` orders, renders the target card, and has zero runtime errors.
    - `[CRM-ORDERSEARCH-002]` (`@prod @prod_safe`) Exercises the full filter matrix (`На паузі`, `Архівні`, multi-status `Активні + На паузі`, date preset `Сьогодні`, chip close `×`, `Очистити всі`, and clear search) verifying network query parity and zero leaked statuses.
    - `[CRM-ORDERSEARCH-003]` (`@mutating`, non-`@prod`) Deterministic `#23585` UI regression guard: seeds `active`, `paused`, and `cancelled` orders with `is_open=true` and one shared token; proves `Активні` shows only active, `На паузі` shows only paused, multi-status excludes `cancelled`, and `Очистити всі` never leaks `cancelled`.
- **`order-search.negative.web.spec.ts`**:
    - `[CRM-ORDERSEARCH-004]` (`@prod @prod_safe`) Verifies unauthenticated `/activeOrders` redirect to `/login`, non-matching and special-character search inputs preserve `status=active`, return `0` items, and cause zero runtime errors.
