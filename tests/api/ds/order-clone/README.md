# DS Order Clone API Tests (`#23572`)

> **Source of Truth:** Redmine [#23572](https://redmine.eco-n-tech.co.uk/issues/23572) (`POST /v1/orders/order/{id}/clone/` preserves `is_open`).

## Run Commands

| Scenario                                             | Command                                                                                      |
| :--------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| Full suite (`dev`)                                   | `npm run run:tests -- api --env=dev --spec=tests/api/ds/order-clone`                         |
| Full suite (`staging`)                               | `npm run run:tests -- api --env=staging --spec=tests/api/ds/order-clone`                     |
| Prod regression (`@prod` positive + negative)        | `npm run run:tests -- api --env=prod --tag=@prod --spec=tests/api/ds/order-clone`            |
| Prod read-only security/boundary only (`@prod_safe`) | `npm run run:tests -- api --env=prod --tag=@prod,@prod_safe --spec=tests/api/ds/order-clone` |
| Smoke only (`API-CLONE-001`)                         | `npm run run:tests -- api --env=prod --tag=@prod,@smoke --spec=tests/api/ds/order-clone`     |

## Coverage

- **`order-clone.positive.api.spec.ts`** (`@ds_api @mutating @smoke/@regression @positive @orders`):
    - `[API-CLONE-001]` (`@prod @smoke`) Clones an open order (`is_open: true`) via `POST /v1/orders/order/{id}/clone/`, verifies `is_open: true`, `name`, `client`, `category`, `addresses`, `hourly_rate`, and `shifts` count are preserved, activates both, and asserts both appear in CRM open orders and `DS_CONTRACTOR_1_PHONE` open feed.
    - `[API-CLONE-002]` (`@prod @regression`) Clones a private order (`is_open: false`), verifies it stays hidden from contractor open feed, and confirms it appears in contractor offers after creating a CRM invite (`POST /v1/orders/order/{id}/invites/`).
    - `[API-CLONE-006]` (`@regression`, non-`@prod`) Clones an open order from both `active` and `paused` statuses and verifies `is_open: true` and core business fields are preserved in each case.
- **`order-clone.negative.api.spec.ts`** (`@ds_api @regression @negative @security @orders`):
    - `[API-CLONE-003]` (`@prod @prod_safe @security`) OWASP `API2:2023`: Unauthenticated and malformed JWT `POST /v1/orders/order/{id}/clone/` both return `401` without server info leaks.
    - `[API-CLONE-004]` (`@prod @prod_safe @security`) OWASP `API5:2023` BFLA: Contractor and HR tokens receive `401`/`403` on CRM clone endpoint.
    - `[API-CLONE-005]` (`@prod @prod_safe @negative`) Boundary: Non-existent and malformed UUIDs return `404`/`400` without `500` or server info leaks.
    - `[API-CLONE-007]` (`@mutating @security`, non-`@prod`) OWASP `API3:2023` Mass Assignment: injected body overrides (`is_open: false`, `status: 'active'`, `hourly_rate: 1`, `name`) are ignored or rejected on clone.
