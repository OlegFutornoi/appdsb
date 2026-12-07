# DS CRM Order Clone Web UI Tests (`#23572`)

> **Source of Truth:** Redmine [#23572](https://redmine.eco-n-tech.co.uk/issues/23572) (`CRM_WEB_URL/activeOrders` → «Клонувати» button).

## Run Commands

| Scenario / Suite                                         | Command                                                                        |
| :------------------------------------------------------- | :----------------------------------------------------------------------------- |
| All CRM Order Clone Web tests on Dev (incl. `@mutating`) | `npm run run:tests -- --env=dev --spec=tests/web/ds/crm/specs/order-clone`     |
| All CRM Order Clone Web tests on Staging                 | `npm run run:tests -- --env=staging --spec=tests/web/ds/crm/specs/order-clone` |
| PROD-safe read-only guard (`@prod`)                      | `npm run run:tests -- --env=prod --spec=tests/web/ds/crm/specs/order-clone`    |

## Coverage Summary

- **`order-clone.positive.web.spec.ts`**:
    - `[CRM-CLONE-001]` (`@mutating @smoke`, non-`@prod`) Seeds an open active order (`is_open: true`), opens it in CRM `/activeOrders`, clicks «Клонувати», intercepts `POST /v1/orders/order/{id}/clone/` (`201`), verifies the cloned order preserves `is_open: true`, `name`, and `hourly_rate` via API with zero runtime errors, and cleans up both orders.
- **`order-clone.negative.web.spec.ts`**:
    - `[CRM-CLONE-002]` (`@prod @prod_safe @security`) Verifies unauthenticated `/activeOrders` redirects to `/login` with «Клонувати» hidden, and an authenticated CRM agent sees an enabled «Клонувати» button on an open active order with zero runtime errors.
