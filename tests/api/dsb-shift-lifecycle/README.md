# DSB Shift Lifecycle API Tests (`tests/api/dsb-shift-lifecycle/`)

## Run Commands

| Scenario / Scope                                               | CLI Command                                                                                                                                                       |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full DSB shift lifecycle (dev, keep order visible)             | `npm run run:tests -- api --env=dev --spec="tests/api/dsb-shift-lifecycle/full-shift-flow.positive.api.spec.ts"`                                                  |
| Full DSB shift lifecycle — 5h worked via `new_time` (fast run) | `SHIFT_DURATION_HOURS=5 SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb-shift-lifecycle/full-shift-flow.positive.api.spec.ts"` |
| Full DSB shift lifecycle (dev, auto-cleanup order)             | `npm run run:tests -- api --env=dev --spec="tests/api/dsb-shift-lifecycle/full-shift-flow.positive.api.spec.ts" --cleanup`                                        |
| All DSB API tests                                              | `npm run run:tests -- api --env=dev --tag=@dsb_api`                                                                                                               |

## Coverage Summary

- **`full-shift-flow.positive.api.spec.ts`**:
    - **`[DSB-SHIFT-001]`** — End-to-end DSB tenant store shift lifecycle without CRM moderation:
        1. Authenticates existing store-attached contractor (`DSB_CONTRACTOR_1_PHONE`) and verifies HR + Contractor share the same active tenant (`GET /v1/tenants/`).
        2. Verifies HR store has `hr_moderation: false` and `auto_publish: true`, and resolves specialties intersecting the contractor's existing categories with the store's active `category-prices`.
        3. HR creates a store order (`POST /v1/orders/external/`) that auto-publishes directly to `active` (no moderation step).
        4. Polls contractor open feed (`GET /v2/orders/order/open/`), applies to the shift, HR confirms (`assigned`), contractor runs `start -> hold -> stop -> report`, HR submits a random shift rating (`1..5`), HR confirms (`agreed`) with `new_time` matching planned duration, and verifies shift notifications + contractor shift counter deltas (`+1`).
        5. Preserves the pre-configured store contractor (never deletes it); cleans up only the created order when `--cleanup` is passed.
