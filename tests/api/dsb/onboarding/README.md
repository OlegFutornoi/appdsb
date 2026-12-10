# DSB Manager Onboarding Checklist API Tests (`#23348`, `#23580`)

> **Source of Truth:** Redmine [#23348](https://redmine.eco-n-tech.co.uk/issues/23348) (FE) & [#23580](https://redmine.eco-n-tech.co.uk/issues/23580) (BE). Verifies `GET/POST /v1/users/contact-person/onboarding/`, `/v1/users/supervisor/onboarding/`, `/v1/users/portal-features/`, and `/v1/users/contact-person/me/` on `dev`.

## Run Commands

| Scenario / Suite                          | Command                                                                                              |
| :---------------------------------------- | :--------------------------------------------------------------------------------------------------- |
| All DSB Onboarding API tests (dev)        | `npm run run:tests -- api --env=dev --spec=tests/api/dsb/onboarding`                                 |
| Positive (`API-ONBOARD-001..002`) (dev)   | `npm run run:tests -- api --env=dev --spec=tests/api/dsb/onboarding/onboarding.positive.api.spec.ts` |
| Negative & RBAC (`API-ONBOARD-003`) (dev) | `npm run run:tests -- api --env=dev --spec=tests/api/dsb/onboarding/onboarding.negative.api.spec.ts` |

## Coverage Summary

- **`onboarding.positive.api.spec.ts`** (`@dsb_hr_api @mutating @regression @positive @orders`):
    - `[API-ONBOARD-001]` Verifies `portal-features` (`onboarding_checklist.business`, no `crm` key), `/me/` non-leak + `can_access_hr_applications`, strict `GET /onboarding/` 3-key Zod contract, and query-param invariance.
    - `[API-ONBOARD-002]` Verifies `POST /onboarding/` `{ action: "start" }` idempotency and resistance to mass-assignment (`started: false`, `celebration_seen`, legacy keys).
- **`onboarding.negative.api.spec.ts`** (`@dsb_hr_api @mutating @regression @negative @boundary @security @orders`):
    - `[API-ONBOARD-003]` Rejects invalid/legacy/fuzz `POST` actions with `400 {"detail":"Unknown action."}` and enforces cross-role (`403`), agent (`403`), and unauthenticated/invalid-JWT (`401`) boundaries.
