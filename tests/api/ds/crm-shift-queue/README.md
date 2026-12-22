# DS CRM Shift Queue API Tests (`#23595`)

> **Source of Truth:** Redmine [#23595](https://redmine.eco-n-tech.co.uk/issues/23595) (related: [#23610](https://redmine.eco-n-tech.co.uk/issues/23610), [#23593](https://redmine.eco-n-tech.co.uk/issues/23593)).

## Run Commands

| Scope / Scenario                              | Command                                                                                                                                                                   |
| :-------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Full CRM Shift Queue API suite (`dev`)        | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/crm-shift-queue/ --repeat-each=1`                                     |
| Backend contract & positive suite (`001–005`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/crm-shift-queue/crm-shift-queue.positive.api.spec.ts --repeat-each=1` |
| Negative, BVA & OWASP security (`006–009`)    | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/crm-shift-queue/crm-shift-queue.negative.api.spec.ts --repeat-each=1` |
| Full API E2E flow without UI (`010`)          | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/crm-shift-queue/crm-shift-queue.flow.api.spec.ts --repeat-each=1`     |
| Read-only UUID BVA (`@prod_safe`, `007`)      | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api -g "API-CRMQUEUE-007" --repeat-each=1`                                             |

## Coverage Summary

- **`crm-shift-queue.positive.api.spec.ts`** (`@ds_crm_api @mutating @smoke/@regression @positive @orders`):
    - `[API-CRMQUEUE-001]` (`@smoke`) Strict `assigned_count + applications_count > count_employees` filtering (excludes `1+1==2` and `2/5` decoys) for `agent` and own `HR`, plus MR 680 `accepted_contractor_shifts` regression check.
    - `[API-CRMQUEUE-002]` (`@regression`) `date_start`/`date_end` filtering across distinct days (`Day+3`, `Day+4`, far-future `[]`) and `include_past=true` toggle for started shifts (`D5`).
    - `[API-CRMQUEUE-003]` (`@smoke`) `GET /shift-queue/{shift_id}/` FIFO ordering (`created_at` ASC), `is_first_job`, `attendance_percent`, view-only `assigned` row, and real `is_overlapped` detection (`D3`).
    - `[API-CRMQUEUE-004]` (`@smoke`) Reasonless `refuse` (`200`, removes `S_FULL_Q` from queue) and open `assign` (`200`, keeps `S_OPEN_Q` as `is_full=true`).
    - `[API-CRMQUEUE-005]` (`@regression`) 2-step SB flow (`D4`): `security_check` counted in `applications_count`, direct `assign` blocked (`400`), `confirm-security-check` → `applied` → `assign`, `reject-security-check` → `refused` (removed from queue).
- **`crm-shift-queue.negative.api.spec.ts`** (`@ds_crm_api @prod_safe/@mutating @smoke/@regression @negative @boundary/@security @orders`):
    - `[API-CRMQUEUE-006]` (`@smoke`) Full-shift `assign` returns `400` (`maximum number of employees already assigned`) without mutating state.
    - `[API-CRMQUEUE-007]` (`@prod_safe`) Read-only nil/malformed UUID boundary checks (`404`) and `anon`/`badJwt` (`401`) / `contractor` (`403`) guards.
    - `[API-CRMQUEUE-008]` (`@regression`) Date BVA and SQLi/XSS query fuzzing (`400` / `200 []`, zero `5xx` or server leaks).
    - `[API-CRMQUEUE-009]` (`@regression`) Real-ID RBAC/BOLA (`contractor` `403`, cross-tenant HR `404` on list+detail, cross-order `shift_id` mismatch `404`).
- **`crm-shift-queue.flow.api.spec.ts`** (`@ds_crm_api @mutating @smoke @positive @orders`):
    - `[API-CRMQUEUE-010]` Full API end-to-end flow without UI in 2 isolated phases: Phase A (`D2`+`D3` → cleanup), Phase B (`D4` SB-lease + fresh `B` → cleanup).
