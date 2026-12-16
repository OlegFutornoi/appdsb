# DSB Tenant Promo Campaigns API Tests (`#23656`)

## Run Commands

| Scope / Scenario                       | Command                                                                                                                                       |
| :------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| Full Promo Campaigns API suite (`dev`) | `npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/promo-campaigns`                                      |
| Positive suite only                    | `npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/promo-campaigns/promo-campaigns.positive.api.spec.ts` |
| Negative / BVA / Security suite only   | `npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/promo-campaigns/promo-campaigns.negative.api.spec.ts` |
| Prod-safe read/auth smoke checks       | `npm run run:tests -- api --env=dev --spec="tests/api/dsb/promo-campaigns/*.spec.ts" --tag=@prod_safe`                                        |

## Coverage Summary

- **`promo-campaigns.positive.api.spec.ts` (`[DSB-CAMPAIGN-001]`–`[DSB-CAMPAIGN-010]`):**
    - Full `scheduled` CRUD lifecycle (`POST`/`GET`/`PATCH` round-trip/`deactivate`/`activate`/`DELETE` `204`).
    - `GET /v1/tenants/promo-campaigns/` `search` (`name`/`description`), `status` filter, pagination non-overlap, and Agent read-only `200`.
    - Positive BVA: `100` active locations, single-day range, `40`-char `badge_text`, `255`-char `name`/`description`.
    - Adjacent non-overlapping dates, schedule reuse after delete/deactivate, `active` & `disabled`-after-start allowed edits.
    - Mobile API v2 (`open`, `detail`, `shifts`) & Mobile Invites (`/v1/mobile/invites/*`) pre-start & active badge delivery + deactivation clearing.
    - Coexistence & rate orthogonality with `+10%` `is_hot_offer` store promotions.
    - Confirmed (`agreed`) shift report (`GET .../report/`), `.xlsx` export (`GET .../report/export/`), deactivation cutoff, and Django Admin read-only verification.
- **`promo-campaigns.negative.api.spec.ts` (`[DSB-CAMPAIGN-011]`–`[DSB-CAMPAIGN-020]`):**
    - `POST`/`PATCH` scalar BVA & `client_ids` collection BVA (`0`, `101`, malformed/nil/deleted/foreign UUIDs).
    - Date-overlap `400 conflicts` (exact, partial, boundary day, and started-then-disabled covered day).
    - Status-based immutability locks (`active`, `disabled`-after-start, and `finished`).
    - OWASP API1/API2/API3/API5/API8: anonymous `401`, HR/Contractor `403`, Agent write `403` (nil & real ID), `404` non-existent IDs, mass assignment, and SQLi/XSS/LIKE-wildcard fuzzing.
