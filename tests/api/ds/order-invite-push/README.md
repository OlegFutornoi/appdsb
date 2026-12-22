# DS Order Invite Push API Tests (`#23678`)

## Run Commands

| Scenario / Suite                                  | Command                                                                                                       |
| :------------------------------------------------ | :------------------------------------------------------------------------------------------------------------ |
| Positive Order Invite Push API (`dev`)            | `npm run run:tests -- --env=dev --spec=tests/api/ds/order-invite-push/order-invite-push.positive.api.spec.ts` |
| Negative & Security Order Invite Push API (`dev`) | `npm run run:tests -- --env=dev --spec=tests/api/ds/order-invite-push/order-invite-push.negative.api.spec.ts` |
| Full Order Invite Push API folder (`dev`)         | `npm run run:tests -- --env=dev --spec=tests/api/ds/order-invite-push/`                                       |

## Coverage Summary

- **`order-invite-push.positive.api.spec.ts`** (`[API-INVPUSH-001..002]`, `@ds_api`, `@mutating`, `@smoke`/`@regression`, `@positive`, `@orders`):
    - `[API-INVPUSH-001]` Verifies `POST /v1/orders/order/{id}/invites/` (`order_invite`) across iOS legacy (`1.7.0`), Android legacy (`1.7.0`), Android target (`1.8.0`), multi-device (`ios + android`), and pushless (`0` devices) contractor topologies, plus decoy exclusion.
    - `[API-INVPUSH-002]` Verifies control non-`order_invite` flow (`change-status -> active` on open vacancy triggering `new_job` push) succeeds cleanly with active iOS + Android devices.
- **`order-invite-push.negative.api.spec.ts`** (`[API-INVPUSH-003]`, `@ds_api`, `@mutating`, `@regression`, `@negative`, `@boundary`, `@security`, `@orders`):
    - `[API-INVPUSH-003]` Verifies unauthenticated `401`, contractor BFLA `403`, invalid/nil UUID `404`, duplicate invite guard (`409`, single CRM invite row), and invalid `device_uid` payloads (`400`, zero `500`/stack leaks).
