# DSB Billing & Invoices API Tests (`#23169`)

## Run Commands

| Scenario                            | Command                                                                                              |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Positive + PDF & Math (dev)         | `npm run run:tests -- api --env=dev --spec="tests/api/dsb/billing/billing.positive.api.spec.ts"`     |
| Positive + PDF & Math (staging)     | `npm run run:tests -- api --env=staging --spec="tests/api/dsb/billing/billing.positive.api.spec.ts"` |
| Negative, RBAC & Boundary (dev)     | `npm run run:tests -- api --env=dev --spec="tests/api/dsb/billing/billing.negative.api.spec.ts"`     |
| Negative, RBAC & Boundary (staging) | `npm run run:tests -- api --env=staging --spec="tests/api/dsb/billing/billing.negative.api.spec.ts"` |
| All DSB Billing API tests           | `npm run run:tests -- api --env=staging --spec=tests/api/dsb/billing`                                |

## Coverage

- **`billing.positive.api.spec.ts`**:
    - `[DSB-BILLING-001]` Validates `GET /v1/tenants/billing/` Zod contract, flat-tier calculation, `next_tier_at`, and tenant `requisites`.
    - `[DSB-BILLING-002]` Validates `GET /v1/tenants/billing/snapshots/` and `.../snapshots/<id>/` contracts, VAT 20%, NBU rate conversion, HTTPS PDF URLs, and contractor breakdown.
    - `[DSB-BILLING-003]` Downloads `rakhunok-YYYY-MM.pdf`, verifies `200 application/pdf`, VAT 20%, totals, customer requisites, and formatting hygiene.
    - `[DSB-BILLING-004]` Downloads `zvit-YYYY-MM.pdf`, verifies NBU date/rate, tier table, active contractors table, and absence of removed Figma detail link.
- **`billing.negative.api.spec.ts`**:
    - `[DSB-BILLING-005]` Verifies `401` on all 5 billing endpoints without auth.
    - `[DSB-BILLING-006]` Verifies BFLA `403` for CRM Agent, HR, and Contractor roles across all 5 endpoints.
    - `[DSB-BILLING-007]` Verifies `404` on non-existent UUIDs, `[400, 404]` on malformed/SQLi IDs, and negative pagination bounds without `5xx` leaks.
