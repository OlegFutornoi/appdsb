# DSB Tenant Admin Shift Control API (`tests/api/dsb/shift-control/`)

> **Source of Truth:** Redmine [#23614](https://redmine.eco-n-tech.co.uk/issues/23614)

## Run Commands

| Scope / Scenario                      | Command                                                                                                                 |
| :------------------------------------ | :---------------------------------------------------------------------------------------------------------------------- |
| Full Shift Control API suite (`dev`)  | `npm run run:tests -- --env=dev --spec=tests/api/dsb/shift-control/shift-control.positive.api.spec.ts`                  |
| Positive + Negative API specs (`dev`) | `npm run run:tests -- --env=dev --tag=@dsb_crm_api,@orders`                                                             |
| Prod-safe read-only & auth checks     | `npm run run:tests -- --env=dev --spec=tests/api/dsb/shift-control/shift-control.negative.api.spec.ts --tag=@prod_safe` |
| All DSB CRM API smoke tests           | `npm run run:tests -- --env=dev --tag=@dsb_crm_api,@smoke`                                                              |

## Coverage Summary

- **`shift-control.positive.api.spec.ts`** (`[DSB-SHIFTCTRL-001]`–`[DSB-SHIFTCTRL-009]`, `[DSB-SHIFTCTRL-018]`): Tenant Admin active-tenant scoping, `tab=all_active` vs `tab=archive` + `limit=1` badge counts + filter/pagination composition, `not_worked=true` recall/precision across `miss_work`/`rejected`/past-ended `working` & `paused` with `shift_control_metrics.unclosed`, `confirmation=pending`/`overdue` + AND combination, strict list/detail/status parity (`reported_at`, `confirmation_deadline`, `is_not_worked`), approving not-worked shifts (`agreed`, `is_started=true`, `is_ended=true`, `is_not_worked=false`, `worked: 1, unclosed: 0`), rejecting `miss_work` & `working` (`compliance`), `reported` regression, and `HR`/`Agent` order-shift CRUD RBAC preservation (`[DSB-SHIFTCTRL-018]`).
- **`shift-control.negative.api.spec.ts`** (`[DSB-SHIFTCTRL-010]`–`[DSB-SHIFTCTRL-017]`): OWASP API1/API2/API3/API4/API5/API8 security audit (anon/invalid JWT `401`, HR/Contractor `403`, BFLA no-shift/order-creation `403`, cross-tenant `X-Tenant-ID` spoofing, BOPLA mass assignment, SQLi/XSS/fuzz), time/duration/break/planned-window BVA, closed billing-month lock, and state-machine/idempotency guards.
