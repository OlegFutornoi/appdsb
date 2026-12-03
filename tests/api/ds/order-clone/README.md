# DS Order Clone API Tests

## Run Commands

| Scenario                                             | Command                                                                                      |
| :--------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| Full suite (`dev`)                                   | `npm run run:tests -- api --env=dev --spec=tests/api/ds/order-clone`                         |
| Full suite (`staging`)                               | `npm run run:tests -- api --env=staging --spec=tests/api/ds/order-clone`                     |
| Prod regression (`@prod` positive + negative)        | `npm run run:tests -- api --env=prod --tag=@prod --spec=tests/api/ds/order-clone`            |
| Prod read-only security/boundary only (`@prod_safe`) | `npm run run:tests -- api --env=prod --tag=@prod,@prod_safe --spec=tests/api/ds/order-clone` |
| Smoke only (`API-CLONE-001`)                         | `npm run run:tests -- api --env=prod --tag=@prod,@smoke --spec=tests/api/ds/order-clone`     |

## Coverage

- **`order-clone.positive.api.spec.ts`** (`@ds_api @prod @mutating @smoke/@regression @positive @orders`):
    - `[API-CLONE-001]` (`@smoke`) Clones an open order (`is_open: true`) via `POST /v1/orders/order/{id}/clone/`, verifies `is_open: true` is preserved, activates both, and asserts both appear in CRM open orders and `DS_CONTRACTOR_1_PHONE` open feed.
    - `[API-CLONE-002]` (`@regression`) Clones a private order (`is_open: false`), verifies it stays hidden from contractor open feed, and confirms it appears in contractor offers after creating a CRM invite (`POST /v1/orders/order/{id}/invites/`).
- **`order-clone.negative.api.spec.ts`** (`@ds_api @prod @prod_safe @regression @negative @security @orders`):
    - `[API-CLONE-003]` (`@prod_safe @security`) Unauthenticated `POST /v1/orders/order/{id}/clone/` returns `401`.
    - `[API-CLONE-004]` (`@prod_safe @security`) BFLA: Contractor and HR tokens receive `401`/`403` on CRM clone endpoint.
    - `[API-CLONE-005]` (`@prod_safe @negative`) Non-existent and malformed UUIDs return `404`/`400` without `500` or server info leaks.
