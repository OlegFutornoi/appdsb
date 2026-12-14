# Order Cancel & Worked-Shift Deletion Guard (DS API)

> **Source of Truth:** Redmine [#23615](https://redmine.eco-n-tech.co.uk/issues/23615)

## Run Commands

| Scope / Case                             | Command                                                                                                                                                         |
| :--------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full feature suite (`dev`)               | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/order-cancel-guard/`                                        |
| Positive suite (`001`–`008`, `018`)      | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/order-cancel-guard/order-cancel-guard.positive.api.spec.ts` |
| Negative & security suite (`009`–`017`)  | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/order-cancel-guard/order-cancel-guard.negative.api.spec.ts` |
| Smoke subset (`@smoke`)                  | `npm run run:tests -- api --env=dev --tag=@ds_api,@smoke,@orders`                                                                                               |
| Read-only prod-safe subset (`014`–`015`) | `npm run run:tests -- api --env=prod --tag=@ds_crm_api,@prod_safe,@orders`                                                                                      |

## Coverage Summary

- **`order-cancel-guard.positive.api.spec.ts`** (`[API-ORDERCANCEL-001]`–`[API-ORDERCANCEL-008]`, `[API-ORDERCANCEL-018]`):
    - `cancelled` & `deactivated` status matrix across all unstarted (`applied`, `security_check`, `assigned`, `auto_assigned`, past-start `assigned`) vs protected (`working`, `paused`, `completed`, `reported`, `agreed`, `compliance`, `miss_work`) & already-cancelled (`rejected`, `refused`, `withdrawn`) statuses + `ContractorShiftTransition` audit integrity (`Order deactivated`).
    - Edge orders (empty, worked-only, applied-only, `paused`, same contractor multi-shift, pushless contractor resilience with empty device list).
    - Live `working` (`pause -> resume -> stop -> report -> agreed`) and `paused` (`resume -> stop -> report -> compliance`) continuation on cancelled orders with active-order control parity.
    - Allowed deletion of unprotected shifts (`empty`, `applied`, `assigned`, `refused`, `204`) and `PUT` time updates on worked shifts.
    - Concurrent `start` vs `cancel` race (`[API-ORDERCANCEL-018]`): verifies consistent final state (`working` with `200` or `refused_auto` with `400/409`, zero `5xx`).
- **`order-cancel-guard.negative.api.spec.ts`** (`[API-ORDERCANCEL-009]`–`[API-ORDERCANCEL-017]`):
    - `confirm: true` contract (`400` on missing or string `"true"`), double-cancel idempotency, HR cancel block (`403`).
    - Direct `DELETE` shift block (`409`) across all 7 protected statuses, on cancelled orders, and on mixed shifts (`agreed` + `assigned`).
    - Atomic `PATCH /v1/orders/external/{id}/` rollback (`400`, preserving `short_description` and co-removed free shifts).
    - OWASP API2/API5/API8 (`401` unauthenticated, `403` Contractor BFLA on real order, `400` SQLi/XSS/enum BVA, `404` nil/malformed UUID BVA).
