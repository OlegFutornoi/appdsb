# DS Manual Security Check API Tests (`#23593`)

> **Source of Truth:** Redmine [#23593](https://redmine.eco-n-tech.co.uk/issues/23593) (related: [#23302](https://redmine.eco-n-tech.co.uk/issues/23302), [#23556](https://redmine.eco-n-tech.co.uk/issues/23556)).

## Run Commands

| Scenario                               | Command                                                                                                                                    |
| :------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| Full suite (`dev`)                     | `npm run run:tests -- api --env=dev --spec="tests/api/ds/manual-security-check"`                                                           |
| Positive suite only (`dev`)            | `npm run run:tests -- api --env=dev --spec="tests/api/ds/manual-security-check/manual-security-check.positive.api.spec.ts"`                |
| Negative / security suite only (`dev`) | `npm run run:tests -- api --env=dev --spec="tests/api/ds/manual-security-check/manual-security-check.negative.api.spec.ts"`                |
| Smoke tests only (`dev`)               | `npm run run:tests -- api --env=dev --tag=@smoke --spec="tests/api/ds/manual-security-check"`                                              |
| Read-only RBAC/UUID BVA (`@prod_safe`) | `npm run run:tests -- api --env=dev --tag=@prod_safe --spec="tests/api/ds/manual-security-check"`                                          |
| Direct Playwright run (`dev`)          | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api "tests/api/ds/manual-security-check/*.api.spec.ts"` |

## Coverage

- **`manual-security-check.positive.api.spec.ts`** (`@ds_api @mutating @smoke/@regression @positive @orders`):
    - `[API-MANUALSEC-001]` (`@smoke`) Verifies `security_check` blocks direct `assign` (`400`), `POST confirm-security-check` (`200`) transitions strictly to `applied` (verified in shift detail & `apply-requests`), and subsequent `assign` (`200`) transitions to `assigned`.
    - `[API-MANUALSEC-002]` (`@smoke`) Verifies `POST reject-security-check` (`200`) transitions `security_check` strictly to `refused` and blocks subsequent `assign` (`400`).
    - `[API-MANUALSEC-003]` (`@regression`) Multi-shift isolation (`S1`, `S2`) & decoy non-SB order precision (`applied`): confirming `S1` and rejecting `S2` never cross-contaminate sibling or decoy shifts.
- **`manual-security-check.negative.api.spec.ts`** (`@ds_api @prod_safe/@mutating @smoke/@regression @negative @security/@boundary`):
    - `[API-MANUALSEC-004]` (`@smoke`) Assign bypass guard contract (`#23302` / `#23593`): `400` matching `assignSecurityCheckErrorSchema` with shift remaining in `security_check`.
    - `[API-MANUALSEC-005]` (`@regression`) Invalid state transitions & idempotency: non-SB `applied` decoy, double `confirm`, `reject` after `assigned`, and `confirm` after `refused` all return `400`.
    - `[API-MANUALSEC-006]` (`@prod_safe @regression @security`) Read-only OWASP API2/API5 & UUID BVA matrix (`anon` 401, `badJwt` 401, `contractor` 403, `agent` nil/malformed UUID 400/404).
    - `[API-MANUALSEC-007]` (`@regression @security`) Real-shift BFLA (`contractor` 403, HR permission audit), invalid `{action}` BVA (`approve`, `bypass`, empty), and API8 fuzzing with zero `5xx` & zero server leaks.
    - `[API-MANUALSEC-008]` (`@regression @boundary`) Concurrency guard: parallel `confirm` + `reject` and parallel double `confirm` yield `[200, 400]` with consistent final status.
