# DS CRM Invites API Tests (`#23535`)

## Run Commands

| Scenario / Suite                                   | Command                                                                                               |
| :------------------------------------------------- | :---------------------------------------------------------------------------------------------------- |
| Positive DS CRM Invites API (`staging`)            | `npm run run:tests -- --env=staging --spec=tests/api/ds/crm-invites/crm-invites.positive.api.spec.ts` |
| Negative & Security DS CRM Invites API (`staging`) | `npm run run:tests -- --env=staging --spec=tests/api/ds/crm-invites/crm-invites.negative.api.spec.ts` |
| Full DS CRM Invites API folder (`dev`)             | `npm run run:tests -- --env=dev --spec=tests/api/ds/crm-invites/`                                     |

## Coverage Summary

- **`crm-invites.positive.api.spec.ts`** (`[API-INVITE-001..005]`, `@ds_api`, `@mutating`, `@smoke`/`@regression`, `@positive`, `@orders`):
    - `[API-INVITE-001]` 1-shift CRM invite lifecycle (Accept): CRM + Mobile `invited -> confirmed`, `confirmed_shifts`, `contractor_shifts` creation, decoy precision.
    - `[API-INVITE-002]` Multi-shift CRM invite (4-shift same-day & 5-day multi-day): selective confirm persists exact `confirmed_shifts` in CRM & Mobile.
    - `[API-INVITE-003]` 1-shift & multi-day Decline: `reject_reason` persisted in CRM & Mobile, `confirmed_shifts=[]`, zero `contractor_shifts`.
    - `[API-INVITE-004]` Calendar date-window filtering (`GET /v1/mobile/invites/{id}/shifts/?date_start&date_end`).
    - `[API-INVITE-005]` Multiple concurrent invites isolation (resolving 1st leaves 2nd `invited` and visible).
- **`crm-invites.negative.api.spec.ts`** (`[API-INVITE-006..010]`, `@ds_api`, `@mutating`, `@regression`, `@negative`, `@boundary`/`@security`, `@orders`):
    - `[API-INVITE-006]` OWASP Auth `401`, RBAC `403`, and BOLA/IDOR isolation (Actor B vs Actor A).
    - `[API-INVITE-007]` Payload & Path BVA (invalid UUIDs, actions, empty/nil/foreign `shift_ids`, date filter BVA).
    - `[API-INVITE-008]` Terminal state transition guards (reject confirmed, confirm rejected).
    - `[API-INVITE-009]` Duplicate CRM invite guard (no duplicate CRM records).
    - `[API-INVITE-010]` OWASP fuzzing (SQLi/XSS/oversized payloads in `contractor_id` and `reject_reason`).
