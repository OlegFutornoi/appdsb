# DSB Manager Onboarding Checklist API Tests (`#23348`, `#23580`)

> **Source of Truth:** Redmine [#23348](https://redmine.eco-n-tech.co.uk/issues/23348) (FE) & [#23580](https://redmine.eco-n-tech.co.uk/issues/23580) (BE). Verifies `GET/POST /v1/users/contact-person/onboarding/`, `/v1/users/supervisor/onboarding/`, `/v1/users/portal-features/`, `/me/`, and the complete repeatable `0% -> 100% -> celebration_seen` lifecycle on the dedicated test supervisor (`DSB_FORA_SUPERVISOR_PHONE`).

## Run Commands

| Scenario / Suite                                               | Command                                                                                                            |
| :------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------- |
| All DSB Onboarding API tests (dev)                             | `npm run run:tests -- api --env=dev --spec=tests/api/dsb/onboarding`                                               |
| Positive + Full 0%-100% E2E (`API-ONBOARD-001..002, 004, 006`) | `npm run run:tests -- api --env=dev --spec=tests/api/dsb/onboarding/onboarding.positive.api.spec.ts`               |
| Negative, RBAC & Order Boundaries (`API-ONBOARD-003, 005`)     | `npm run run:tests -- api --env=dev --spec=tests/api/dsb/onboarding/onboarding.negative.api.spec.ts`               |
| API-ONBOARD-001 live reads                                     | `npm run run:tests -- --env=prod --tag=@prod_safe --spec=tests/api/dsb/onboarding/onboarding.positive.api.spec.ts` |

## Coverage Summary

- **`onboarding.positive.api.spec.ts`** (`@dsb_hr_api @mutating @regression @positive @orders`):
    - `[API-ONBOARD-001]` Verifies `portal-features` (`onboarding_checklist.business`, no `crm` key), `/me/` non-leak + `can_access_hr_applications`, strict `GET /onboarding/` 3-key Zod contract, and query-param invariance.
    - `[API-ONBOARD-002]` Verifies `POST /onboarding/` `{ action: "start" }` idempotency, persistence, and resistance to mass-assignment (`started: false`, `celebration_seen`, legacy keys).
    - `[API-ONBOARD-004]` Full repeatable `0% → 25% → 50% → 75% → 100% → POST celebration_seen` lifecycle on freshly reset supervisor (`DSB_FORA_SUPERVISOR_PHONE`): verifies scope isolation from manager's orders, `applied`/`withdrawn` non-completion of `pick_workers`, `assigned` completion, `completed` vs `reported` gate on `confirm_shift`, `agreed` → `rate_workers`, duplicate rating `400`, and live `POST celebration_seen` idempotency.
    - `[API-ONBOARD-006]` Edge transitions on freshly reset supervisor: assigned-then-rejected shift (`rejected`) monotonically preserves `pick_workers.done=true`, and `compliance` shift confirmation completes `confirm_shift` and unlocks `rate_workers.available=true`.
- **`onboarding.negative.api.spec.ts`** (`@dsb_hr_api @mutating @regression @negative @boundary @security @orders`):
    - `[API-ONBOARD-003]` Rejects invalid/legacy/BVA/fuzz `POST` actions with `400 {"detail":"Unknown action."}` and enforces cross-role (`403`), agent (`403`), and unauthenticated/invalid-JWT (`401`) boundaries.
    - `[API-ONBOARD-005]` Verifies supervisor calling `/contact-person/onboarding/` (`403`), invalid supervisor `POST` non-mutation (`400`), `refused` non-completion of `pick_workers`, `deleted` order exclusion (`create_order.done=false`), premature `POST celebration_seen` at `0%` (`200`, `celebration_seen=true` without mutating `started`/steps), and `archived` order boundary (`create_order.done=true`, `pick_workers.available=false`).
