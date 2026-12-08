# DS Order Deeplink API Tests (`#23513`, `#23584`)

> **Source of Truth:** Redmine [#23513](https://redmine.eco-n-tech.co.uk/issues/23513) & [#23584](https://redmine.eco-n-tech.co.uk/issues/23584) (`OrderWithAssigned.deeplink` on `GET /v1/orders/order/` and `GET /v1/orders/order/{id}/`).

## Run Commands

| Scenario / Suite                        | Command                                                                             |
| :-------------------------------------- | :---------------------------------------------------------------------------------- |
| All Order Deeplink API tests (`dev`)    | `npm run run:tests -- --env=dev --grep="API-DEEPLINK"`                              |
| Positive smoke & lifecycle only (`dev`) | `npm run run:tests -- --env=dev --grep="API-DEEPLINK-00[1-4]"`                      |
| Negative, BVA & security only (`dev`)   | `npm run run:tests -- --env=dev --grep="API-DEEPLINK-00[5-8]"`                      |
| Read-only `@prod_safe` subset (`dev`)   | `npm run run:tests -- --env=dev --tag=@ds_crm_api,@prod_safe --grep="API-DEEPLINK"` |

## Coverage Summary

- **`order-deeplink.positive.api.spec.ts`**
    - `[API-DEEPLINK-001]` Validates OneLink format (`https://dospravy.onelink.me/JqYC`, `deep_link_value === id`, `deep_link_sub1 === "order"`, `deep_link_sub2 === category`) across exported active orders.
    - `[API-DEEPLINK-002]` Verifies 1:1 `deeplink` parity between `GET /v1/orders/order/` and `GET /v1/orders/order/{id}/` for both exported and unexported (`""`) orders.
    - `[API-DEEPLINK-003]` (`@mutating`) Full E2E lifecycle: creates a fresh order (`moderation` → `""`), triggers Netpeak export while non-active (verifies excluded from CSV & `deeplink === ""`), activates it (`active` before export → `""`), triggers `NETPEAK_ORDERS_CSV_URL` (verifies CSV OneLink + 1:1 API parity), triggers a 2nd export (verifies immutability), archives the order (verifies excluded from CSV while persisted `deeplink` is retained forever), and cleans up via `CleanupRegistry`.
    - `[API-DEEPLINK-004]` Verifies non-active orders always return `typeof deeplink === "string"` (never `null`/`undefined`).
- **`order-deeplink.negative.api.spec.ts`**
    - `[API-DEEPLINK-005]` (`@mutating`) Verifies `deeplink` is `readOnly` — client-supplied phishing/XSS/oversized payloads in `POST`/`PATCH /v1/orders/external/` (both HR and Agent actors) are never persisted.
    - `[API-DEEPLINK-006]` (`@mutating`) Verifies unauthenticated list (`401`), invalid Bearer token (`401`), and Contractor JWT (`403`/`404`) auth & RBAC boundaries.
    - `[API-DEEPLINK-007]` (`@mutating`) Path `{id}` BVA & SQLi/path-traversal matrix (non-UUID, `0`, `-1`, non-existent UUID, 256-char ID, SQLi, path traversal) returns clean `400`/`404` without `500` or server info leaks.
    - `[API-DEEPLINK-008]` (`@prod_safe`) Query parameter BVA (`limit=0/-1/10000`, `offset=-1`, invalid `status`/`is_open`) returns clean `200`/`400` without `500`.
