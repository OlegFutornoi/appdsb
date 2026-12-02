# DSB CRM Invites API Tests (`tests/api/dsb/crm-invites/`)

> Source of Truth: [Redmine #23537](https://redmine.eco-n-tech.co.uk/issues/23537)

## Run Commands

| Scenario / Suite                                | CLI Command                                                                                                       |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| All DSB CRM Invites API tests (dev)             | `npm run run:tests -- api --env=dev --spec="tests/api/dsb/crm-invites/*.api.spec.ts"`                             |
| Positive CRM Invites API suite (dev)            | `npm run run:tests -- api --env=dev --spec="tests/api/dsb/crm-invites/crm-invites.positive.api.spec.ts"`          |
| Negative & Security CRM Invites API suite (dev) | `npm run run:tests -- api --env=dev --spec="tests/api/dsb/crm-invites/crm-invites.negative.api.spec.ts"`          |
| Direct Playwright run (dev)                     | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/crm-invites` |
| Smoke test only (`[DSB-INVITE-001]`)            | `npm run run:tests -- api --env=dev --tag=@dsb_api,@smoke,@orders`                                                |

## Coverage Summary

- **`crm-invites.positive.api.spec.ts`** (`@dsb_api @regression @mutating @positive @orders`):
    - **`[DSB-INVITE-001]`** (`@smoke`) — 1-shift future order CRM invite (`POST /v1/orders/order/{id}/invites/`) -> verified across CRM list, mobile invites list, mobile invited orders, invite detail, and shifts list -> contractor confirms -> `status` transitions `invited` -> `confirmed` with matching `confirmed_shifts`.
    - **`[DSB-INVITE-002]`** — 2-shift future order CRM invite -> detail & `/shifts/` return both shifts -> contractor confirms 1 selected shift -> `confirmed_shifts` contains only the selected shift ID.
    - **`[DSB-INVITE-003]`** — CRM invite rejection with `reject_reason` -> `status` transitions `invited` -> `rejected`, disappears from active mobile inbox (`GET /v1/mobile/invites/`), and persists in `GET /v1/mobile/invites/{id}/` and CRM invite lists.
    - **`[DSB-INVITE-004]`** — Duplicate CRM invite returns `409 Conflict`; re-confirming or re-rejecting an already confirmed invite returns `409 Conflict` with unchanged state.
- **`crm-invites.negative.api.spec.ts`** (`@dsb_api @regression @mutating @negative @orders`):
    - **`[DSB-INVITE-005]`** (`@security`) — Unauthenticated `401` across all 7 invite endpoints, RBAC (`[401, 403]` when contractor calls CRM invite routes), BOLA/IDOR (`[403, 404]` when contractor 2 reads/patches contractor 1's invite), zero info leak, and unchanged invite state.
    - **`[DSB-INVITE-006]`** (`@boundary`) — Invalid UUIDs (`[400, 404]`), missing `contractor_id`, invalid `action` enum, empty `shift_ids: []`, and non-existent `shift_ids` (`[400, 422]`) with zero info leak and unchanged invite state.
    - **`[DSB-INVITE-007]`** (`@security`) — `SECURITY_FUZZ_PAYLOADS` in `contractor_id` and `reject_reason` never cause 5xx or server info leaks, leaving existing invites unchanged.
