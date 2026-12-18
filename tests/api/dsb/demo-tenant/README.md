# DSB DEMO Tenant Logic, Isolation & Availability API Tests (`#23635`)

> **Source of Truth:** Redmine [#23635](https://redmine.eco-n-tech.co.uk/issues/23635). Verifies the `DEMO Retail Group` tenant (`dev`), Sales/Admin/Agent/HR/Supervisor/Contractor flows, Dashboard KPIs, cross-tenant isolation (DEMO ↔ Fora), and all critical multi-tenancy constraints documented in `#23635`.

## Run Commands

| Scenario / Suite                                            | Command                                                                                                              |
| :---------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------- |
| Seed DEMO tenant on `dev`                                   | `npx tsx scripts/seed-demo-tenant.ts --env=dev`                                                                      |
| All DEMO Tenant API tests (`staging` — Озерний торг)        | `npm run run:tests -- api --env=staging --spec=tests/api/dsb/demo-tenant`                                            |
| All DEMO Tenant API tests (`dev` — DEMO Retail Group)       | `npm run run:tests -- api --env=dev --spec=tests/api/dsb/demo-tenant`                                                |
| Positive E2E & Dashboard (`DSB-DEMO-001..007, 011..012`)    | `npm run run:tests -- api --env=staging --spec=tests/api/dsb/demo-tenant/demo-tenant.positive.api.spec.ts`           |
| Negative, Isolation & Chain BOLA (`DSB-DEMO-008..010, 013`) | `npm run run:tests -- api --env=staging --spec=tests/api/dsb/demo-tenant/demo-tenant.negative.api.spec.ts`           |
| Full Multi-Tenant Security Matrix (`DSB-ISO-001..017`)      | `npm run run:tests -- api --env=staging --spec=tests/api/dsb/demo-tenant/demo-tenant-isolation.negative.api.spec.ts` |

## Coverage Summary

- **`demo-tenant.positive.api.spec.ts`** (`@dsb_api @mutating @regression @positive @orders`):
    - `[DSB-DEMO-001]` Verifies `DEMO Retail Group` tenant profile (`GET /v1/tenants/me/`).
    - `[DSB-DEMO-002]` Verifies all Sales/Admin/Agent accounts (`D2.1`–`D2.3`) authenticate and resolve the DEMO tenant.
    - `[DSB-DEMO-003]` Verifies `DEMO Маркет №1..3` stores, category hourly rates, HR contacts (`D5.1`–`D5.3`), and Supervisor (`D5.4`).
    - `[DSB-DEMO-004]` Verifies all 6 DEMO contractors (`D6.1`–`D6.6`) exist with specializations and authenticate via OTP.
    - `[DSB-DEMO-005]` Verifies full live E2E cycle inside DEMO (HR creates order → CRM invites → contractor confirms → starts/ends shift → HR confirms & rates).
    - `[DSB-DEMO-006]` Verifies seeded multi-state orders/shifts (`D7`) in CRM orders list.
    - `[DSB-DEMO-007]` Verifies DEMO Dashboard (`overview`, `locations`, `people`, `pending`, `outcomes`) returns non-empty, consistent KPIs.
- **`demo-tenant.negative.api.spec.ts`** (`@dsb_api @mutating @regression @negative @security`):
    - `[DSB-DEMO-008]` Verifies cross-tenant isolation between DEMO and Fora (stores, orders, contractors).
    - `[DSB-DEMO-010]` Verifies unauthenticated `401` and cross-role `403` RBAC boundaries on tenant endpoints.
- **`demo-tenant-isolation.negative.api.spec.ts`** (`@dsb_api @mutating @regression @negative @security`):
    - `[DSB-ISO-001]`–`[DSB-ISO-012]` Full 15-vector fail-by-design (`DEMO ↔ Fora`) multi-tenant security matrix: Tenant Switch Spoofing, Billing/PDF BOLA, Dashboard Filter Poisoning, Orders/Shifts/Invites BOLA, Contractors PII/Notes/History/Audit BOLA, Dubidoc/Passport & `/media/` leak, Companies/Contacts/Prices/Autocomplete BOLA, Tenant Admin Objects BOLA, Relationship Orders/Promotions/WS Notifications, Public Open Feed isolation, `#23635` global uniqueness collisions, and Shared Contractor notes/shifts/ratings isolation (fails RED whenever a hole or collision exists).
