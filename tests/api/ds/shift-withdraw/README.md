# DS Shift Withdraw Before Confirmation API Tests (`#23335`, `#23538`)

> **Source of Truth:** Redmine [#23335](https://redmine.eco-n-tech.co.uk/issues/23335) & [#23538](https://redmine.eco-n-tech.co.uk/issues/23538) (Release V22). All created test orders are hard-deleted in `finally` via `CleanupRegistry`.

## Run Commands

| Scenario / Suite                                    | Command                                                                                                                   |
| :-------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------ |
| All Shift Withdraw tests on PROD (auto hard-delete) | `npm run run:tests -- api --env=prod --spec=tests/api/ds/shift-withdraw`                                                  |
| All Shift Withdraw tests on Staging (with cleanup)  | `npm run run:tests -- api --env=staging --cleanup --spec=tests/api/ds/shift-withdraw`                                     |
| Positive only (`API-WITHDRAW-001..002`)             | `npm run run:tests -- api --env=staging --cleanup --spec=tests/api/ds/shift-withdraw/shift-withdraw.positive.api.spec.ts` |
| Negative & BOLA only (`API-WITHDRAW-003`)           | `npm run run:tests -- api --env=staging --cleanup --spec=tests/api/ds/shift-withdraw/shift-withdraw.negative.api.spec.ts` |

## Coverage Summary

- **`shift-withdraw.positive.api.spec.ts`** (`@ds_api @prod @regression @positive @mutating @orders`):
    - `[API-WITHDRAW-001]` Contractor withdraws unconfirmed shift (`applied` → `withdrawn`), verifies removal from `GET /v1/orders/apply-requests/`, and confirms re-apply succeeds.
    - `[API-WITHDRAW-002]` Batch withdraw on 2-shift apply request withdraws unconfirmed shift while keeping already-`assigned` shift untouched.
- **`shift-withdraw.negative.api.spec.ts`** (`@ds_api @prod @regression @negative @boundary @mutating @orders`):
    - `[API-WITHDRAW-003]` Rejects empty `reason_id` (`400`), cross-contractor BOLA (`403`/`404`), and withdraw on already-`assigned` shift (`400`).
