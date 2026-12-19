# DSB Promo Campaigns API Smoke Tests (`#23656`)

> **Source of Truth:** Redmine [#23656](https://redmine.eco-n-tech.co.uk/issues/23656) (BE) / [#23679](https://redmine.eco-n-tech.co.uk/issues/23679) (FE)

## Run Commands

| Scenario / Suite                             | Command                                                                                                            |
| :------------------------------------------- | :----------------------------------------------------------------------------------------------------------------- |
| All Promo Campaigns smoke (`staging`)        | `npm run run:tests -- api --env=staging --spec=tests/api/dsb/promo-campaigns`                                      |
| All Promo Campaigns smoke (`prod`, `@prod`)  | `npm run run:tests -- api --env=prod --spec=tests/api/dsb/promo-campaigns`                                         |
| Read-only & security only (`prod_safe`)      | `npm run run:tests -- api --env=prod --spec=tests/api/dsb/promo-campaigns --tag=@prod_safe`                        |
| Positive CRUD lifecycle (`staging` / `prod`) | `npm run run:tests -- api --env=staging --spec=tests/api/dsb/promo-campaigns/promo-campaigns.positive.api.spec.ts` |

## Coverage Summary

- **`promo-campaigns.positive.api.spec.ts`**:
    - `[DSB-PROMO-001]` (`@prod`, `@prod_safe`, `@smoke`) Validates `GET /v1/tenants/promo-campaigns/`, detail `GET /<id>/`, `GET /<id>/report/` totals, and XLSX `GET /<id>/report/export/`.
    - `[DSB-PROMO-002]` (`@prod`, `@mutating`, `@smoke`) Full CRUD smoke on a far-future `scheduled` campaign (`POST` create → `PATCH` update → `POST deactivate/` → `POST activate/` → `GET report/` → `GET report/export/` → `DELETE` cleanup).
- **`promo-campaigns.negative.api.spec.ts`**:
    - `[DSB-PROMO-003]` (`@prod`, `@prod_safe`, `@smoke`, `@security`) Enforces `401` (anon/invalid JWT) and `403` (contractor) on `/v1/tenants/promo-campaigns/`.
    - `[DSB-PROMO-004]` (`@prod`, `@mutating`, `@smoke`, `@boundary`) Rejects `badge_text` > 40 chars, empty `client_ids: []`, and reversed dates (`date_to < date_from`) with `400`.

Production writes require `DSB_AQTEST_COMPANY_ID` matching the active AQTEST store. Without an ID on dev or staging, exactly one active AQTEST or AQATEST must be identifiable in the returned company list. A failed teardown fails the test.
