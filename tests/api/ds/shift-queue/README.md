# DS Mobile Shift Queue API Tests (`#23610` / `#23595`)

## Run Commands

| Scope / Scenario                                 | Command                                                                                         |
| :----------------------------------------------- | :---------------------------------------------------------------------------------------------- |
| Full Shift Queue API suite (`dev`)               | `npx playwright test tests/api/ds/shift-queue/ --repeat-each=1`                                 |
| Positive contract & queue transitions (`@smoke`) | `npx playwright test tests/api/ds/shift-queue/shift-queue.positive.api.spec.ts --repeat-each=1` |
| Negative, BVA & OWASP security                   | `npx playwright test tests/api/ds/shift-queue/shift-queue.negative.api.spec.ts --repeat-each=1` |
| Read-only UUID BVA (`@prod_safe`)                | `npx playwright test tests/api/ds/shift-queue/ -g "API-QUEUE-005" --repeat-each=1`              |

## Coverage Summary

- **`shift-queue.positive.api.spec.ts`**
    - `[API-QUEUE-001]` Verifies `count_employees`, `assigned_count`, `applications_count`, and `is_full` across `GET /v2/orders/order/{id}/shifts/`, `GET /v1/orders/order/{id}/shifts/`, and `GET /v1/orders/order/{id}/` for both authenticated and anonymous callers.
    - `[API-QUEUE-002]` Verifies counter isolation across free (`0/2`), partial (`1/2`), and full (`1/1`) shifts, confirming assigned contractors are excluded from `applications_count`.
    - `[API-QUEUE-003]` Verifies applying to a full shift succeeds without over-assignment (`assigned_count` stays `1`) and increments `applications_count` so the next caller sees queue `#2`.
    - `[API-QUEUE-004]` Verifies withdrawing a queued application decrements `applications_count` back to `0` while keeping `assigned_count=1` and `is_full=true`.
- **`shift-queue.negative.api.spec.ts`**
    - `[API-QUEUE-005]` Nil and malformed order UUID boundary checks on `v2` and `v1` shift endpoints (`400`/`404`, zero `5xx`, zero server leaks).
    - `[API-QUEUE-006]` Duplicate apply to the same full shift never returns `5xx` and never double-increments `applications_count`.
    - `[API-QUEUE-007]` Malformed/inverted `date_start`/`date_end` BVA and SQLi/XSS query fuzzing on `/v2/orders/order/{id}/shifts/`.
    - `[API-QUEUE-008]` OWASP API2/API5/AP-010 audit confirming anonymous `/v2/orders/order/{id}/shifts/` leaks zero HR contacts, contractor phones/IDs, or `accepted_contractor_shifts`.
