# DSB CRM Promo Campaigns Web Tests (`#23679`)

> **Source of Truth:** Redmine [#23679](https://redmine.eco-n-tech.co.uk/issues/23679) · Related [#23656](https://redmine.eco-n-tech.co.uk/issues/23656) · [#23671](https://redmine.eco-n-tech.co.uk/issues/23671)

## Run Commands

| Scenario / Suite                       | Command                                                                                                                                                                          |
| :------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full CRM Promo Campaigns suite (`dev`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/dsb/crm/specs/promo-campaigns --workers=1`                                      |
| Positive suite only (`dev`)            | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/dsb/crm/specs/promo-campaigns/promo-campaigns.positive.web.spec.ts --workers=1` |
| Negative / Security / Boundary (`dev`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/dsb/crm/specs/promo-campaigns/promo-campaigns.negative.web.spec.ts --workers=1` |
| Live read-only preview smoke (`prod`)  | `npm run run:tests -- --env=prod --spec=tests/web/dsb/crm/specs/promo-campaigns --tag=@prod_safe`                                                                                |

## Coverage Summary

- **`promo-campaigns.positive.web.spec.ts`**:
    - `[DSBCRM-PROMO-001]` (`@prod`, `@prod_safe`, `@smoke`) Four-step cashback preview for the resolved test store (`AQATEST` on dev/staging, `AQTEST` on prod) without publishing.
    - `[DSBCRM-CAMPAIGN-001]` List headers, create button, and rendered row parity with API response.
    - `[DSBCRM-CAMPAIGN-002]` Search by token, empty hit, clear search reset, status filter (`Фільтри` → `Вимкнена` → `Усі`), and disjoint pagination (`offset=10`).
    - `[DSBCRM-CAMPAIGN-003]` Four-step wizard create → `POST 201` → fresh `GET` persistence check.
    - `[DSBCRM-CAMPAIGN-004]` Row action menu exposes edit option without accidental mutations.
    - `[DSBCRM-CAMPAIGN-005]` UI toggle `deactivate`/`activate` and UI `DELETE` modal (`204` → `404`).
    - `[DSBCRM-CAMPAIGN-006]` Cancel draft edit with zero writes, then save `name`/`description` (`PATCH 200`) and confirm persistence.
    - `[DSBCRM-CAMPAIGN-011]` Admin and Agent open campaign report and verify totals match API.
    - `[DSBCRM-CAMPAIGN-012]` XLSX export returns `200` with spreadsheet content type.
- **`promo-campaigns.negative.web.spec.ts`**:
    - `[DSBCRM-CAMPAIGN-007]` `finished` (view-only menu), `disabled`-after-start (`Редагувати` only, no reactivate/delete), and `active` (no delete, `date_from` locked on edit page) enforce distinct UI restrictions with zero mutations.
    - `[DSBCRM-CAMPAIGN-008]` Badge length boundaries (`1`/`39`/`40`/`41` overflow) and `0/100` locations guard.
    - `[DSBCRM-CAMPAIGN-009]` Missing required name and reversed dates block creation without `POST`.
    - `[DSBCRM-CAMPAIGN-010]` Overlapping campaign dates on the same location return `400` conflict with zero partial write.
    - `[DSBCRM-CAMPAIGN-013]` Agent is strictly read-only (`Створити кампанію` hidden, only `Переглянути` in row menu, direct detail URL `/promo-campaigns/:id` has disabled inputs & hidden `Зберегти`, zero mutations).
    - `[DSBCRM-CAMPAIGN-014]` Guest deep-link to `/promo-campaigns` redirects to `/login` with zero protected payloads.
    - `[DSBCRM-CAMPAIGN-015]` Literal punctuation / XSS search inputs and `1280×800` / `1440×900` zero horizontal overflow.
