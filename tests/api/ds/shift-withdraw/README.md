# DS Shift Withdraw & CRM Withdrawn Apply Requests API Tests (`#23335`, `#23538`, `#23571`)

> **Source of Truth:** Redmine [#23335](https://redmine.eco-n-tech.co.uk/issues/23335), [#23538](https://redmine.eco-n-tech.co.uk/issues/23538) (Release V22), and [#23571](https://redmine.eco-n-tech.co.uk/issues/23571) (Release V23). All created test orders are hard-deleted in `finally` via `CleanupRegistry`.

## Run Commands

| Scenario / Suite                                                     | Command                                                                                                                   |
| :------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------ |
| All Shift Withdraw tests on DEV                                      | `npm run run:tests -- api --env=dev --spec=tests/api/ds/shift-withdraw`                                                   |
| CRM Withdrawn Apply Requests Positive (`API-WITHDRAW-004..006`, dev) | `npm run run:tests -- api --env=dev --spec=tests/api/ds/shift-withdraw/crm-withdrawn-apply-requests.positive.api.spec.ts` |
| CRM Withdrawn Apply Requests Negative (`API-WITHDRAW-007..008`, dev) | `npm run run:tests -- api --env=dev --spec=tests/api/ds/shift-withdraw/crm-withdrawn-apply-requests.negative.api.spec.ts` |
| Contractor Withdraw tests on PROD (auto hard-delete)                 | `npm run run:tests -- api --env=prod --spec=tests/api/ds/shift-withdraw`                                                  |
| Contractor Withdraw Positive (`API-WITHDRAW-001..002`)               | `npm run run:tests -- api --env=staging --cleanup --spec=tests/api/ds/shift-withdraw/shift-withdraw.positive.api.spec.ts` |
| Contractor Withdraw Negative & BOLA (`API-WITHDRAW-003`)             | `npm run run:tests -- api --env=staging --cleanup --spec=tests/api/ds/shift-withdraw/shift-withdraw.negative.api.spec.ts` |

## Coverage Summary

- **`shift-withdraw.positive.api.spec.ts`** (`@ds_api @prod @regression @positive @mutating @orders`):
    - `[API-WITHDRAW-001]` Contractor withdraws unconfirmed shift (`applied` → `withdrawn`), verifies removal from `GET /v1/orders/apply-requests/`, and confirms re-apply succeeds.
    - `[API-WITHDRAW-002]` Batch withdraw on 2-shift apply request withdraws unconfirmed shift while keeping already-`assigned` shift untouched.
- **`shift-withdraw.negative.api.spec.ts`** (`@ds_api @prod @regression @negative @boundary @mutating @orders`):
    - `[API-WITHDRAW-003]` Rejects empty `reason_id` (`400`), cross-contractor BOLA (`403`/`404`), and withdraw on already-`assigned` shift (`400`).
- **`crm-withdrawn-apply-requests.positive.api.spec.ts`** (`@ds_crm_api @mutating @regression @positive @orders`):
    - `[API-WITHDRAW-004]` Verifies `include_withdrawn` truthy/falsy flag matrix (`1`/`true`/`True` vs default/`0`/`false`/`FALSE`/`yes`/empty) and `withdrawn_at` contract semantics across full and partial withdraw groups.
    - `[API-WITHDRAW-005]` Verifies full-withdraw card `POST /v1/orders/apply-requests/{uuid}/dismiss/` (`200`, `{apply_request, hidden: true}`), idempotent repeat (`200`), unchanged `withdrawn` status, and re-apply creating a new visible `applied` group.
    - `[API-WITHDRAW-006]` Verifies partial-withdraw group remains intact and confirming remaining `applied` shifts leaves the `withdrawn` shift untouched.
- **`crm-withdrawn-apply-requests.negative.api.spec.ts`** (`@ds_crm_api @mutating @regression @negative @boundary @security @orders`):
    - `[API-WITHDRAW-007]` Enforces RBAC & endpoint boundaries: HR ignores `include_withdrawn=1` (no `withdrawn`, no `withdrawn_at`) and gets `403` on `dismiss`; unauthenticated requests return `401`; `GET /v1/orders/open-shift/{contractor_id}/open/?include_withdrawn=1` ignores flag.
    - `[API-WITHDRAW-008]` Rejects `dismiss` on partial card (`400`), archived order (`404` + hidden from list), malformed/unknown UUID (`400`/`404`), and `PATCH open-shift` refusing a `withdrawn` shift (`400`).
