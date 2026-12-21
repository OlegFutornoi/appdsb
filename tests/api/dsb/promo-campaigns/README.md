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
    - `[DSB-PROMO-005]` (`@mutating`, `@regression`) Pre-start `deactivate` frees dates, allows editing while disabled, `activate` restores `scheduled`, `DELETE` returns `204` then `404` and frees dates for reuse, plus deleting a disabled-before-start campaign.
    - `[DSB-PROMO-011]` (`@mutating`, `@regression`) Positive BVA: same-day range, `40`-char `badge_text`, `255`-char `name`/`description`, omitted default `reward_type`, and full `client_ids` replacement (`A → B → A`).
    - `[DSB-PROMO-013]` (`@mutating`, `@regression`) Search by `name`/`description`, literal punctuation, `status` filter + search combo, `limit=1` disjoint pagination, and past-last empty page.
    - `[DSB-PROMO-014]` (`@mutating`, `@regression`) Adjacent non-overlapping date ranges on the same location both succeed (`201`).
    - `[DSB-PROMO-015]` (`@mutating`, `@regression`) Mobile API feed/detail/shifts/invites reflect scheduled campaign badge, clear on `deactivate`, and restore on `activate`.
    - `[DSB-PROMO-016]` (`@mutating`, `@regression`) Empty report totals, valid ZIP `.xlsx` magic bytes (`PK\x03\x04`), and `404` on unknown detail/report IDs.
- **`promo-campaigns.negative.api.spec.ts`**:
    - `[DSB-PROMO-003]` (`@prod`, `@prod_safe`, `@smoke`, `@security`) Enforces `401` (anon/invalid JWT) and `403` (contractor) on `/v1/tenants/promo-campaigns/`.
    - `[DSB-PROMO-004]` (`@prod`, `@mutating`, `@smoke`, `@boundary`) Rejects `badge_text` > 40 chars, empty `client_ids: []`, and reversed dates (`date_to < date_from`) with `400`.
    - `[DSB-PROMO-006]` (`@mutating`, `@regression`) Rejects overlapping dates on the same location with `400` and exact `conflicts[]` (`client_id`, `campaign_id`), preserving the original campaign.
    - `[DSB-PROMO-007]` (`@mutating`, `@regression`) Verifies `finished` campaigns reject `DELETE`, `PATCH`, `activate`, and `deactivate` with `400` and stay unchanged.
    - `[DSB-PROMO-008]` (`@mutating`, `@regression`, `@security`) Verifies Agent can read (`200`) but receives `403` on `POST`, `PATCH`, `deactivate`, `activate`, and `DELETE`.
    - `[DSB-PROMO-009]` (`@mutating`, `@regression`) Verifies `disabled`-after-start campaign (`date_from <= today`) rejects `DELETE`, `activate`, and locked-field `PATCH` (`badge_text`, `date_from`) with `400` and stays unchanged.
    - `[DSB-PROMO-010]` (`@mutating`, `@regression`) Verifies `name > 255` rejected (`400`), `active` campaign rejects `DELETE` and locked-field `PATCH` (`date_from`, `badge_text`, `reward_value`) with `400`, and HR role receives `403` on list & create.
    - `[DSB-PROMO-012]` (`@mutating`, `@regression`) Negative BVA (`empty` required fields, `description > 255`, invalid `reward_type`, nondecimal `reward_value`, malformed/nil/`101` `client_ids`) → `400` + `assertNoServerInfoLeak` + `AP-007` safety cleanup.
    - `[DSB-PROMO-017]` (`@mutating`, `@regression`) Server-calculated fields (`status`, `is_active`, `locations_count`, `shifts_count`) cannot be forged on `POST`/`PATCH`, and an `active` campaign covering today blocks overlap with exact `conflicts[]` (`client_id`, `campaign_id`).

Production writes require `DSB_AQTEST_COMPANY_ID` matching the active AQTEST store. Without an ID on dev or staging, exactly one active AQTEST or AQATEST must be identifiable in the returned company list. A failed teardown fails the test.
