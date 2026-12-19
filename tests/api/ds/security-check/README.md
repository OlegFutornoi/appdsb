# DS Security Check Logic API Tests (`#23556`)

> **Source of Truth:** Redmine [#23556](https://redmine.eco-n-tech.co.uk/issues/23556) (linked FE: [#23557](https://redmine.eco-n-tech.co.uk/issues/23557), MR [!672](https://gitlab.com/Rybak/towork-python-django/-/merge_requests/672)).

## Run Commands

| Scenario                               | Command                                                                                                                             |
| :------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------- |
| Full suite (`dev`)                     | `npm run run:tests -- api --env=dev --spec="tests/api/ds/security-check"`                                                           |
| Positive suite only (`dev`)            | `npm run run:tests -- api --env=dev --spec="tests/api/ds/security-check/security-check.positive.api.spec.ts"`                       |
| Negative / security suite only (`dev`) | `npm run run:tests -- api --env=dev --spec="tests/api/ds/security-check/security-check.negative.api.spec.ts"`                       |
| Smoke tests only (`dev`)               | `npm run run:tests -- api --env=dev --tag=@smoke --spec="tests/api/ds/security-check"`                                              |
| Read-only RBAC/BOLA (`@prod_safe`)     | `npm run run:tests -- api --env=dev --tag=@prod_safe --spec="tests/api/ds/security-check"`                                          |
| Direct Playwright run (`dev`)          | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api "tests/api/ds/security-check/*.api.spec.ts"` |

## Coverage

- **`security-check.positive.api.spec.ts`** (`@ds_api @mutating @smoke/@regression @positive @orders`):
    - `[API-SECCHECK-001]` (`@smoke`) Multipart `PATCH /v1/companies/company/{id}/` persistence, partial `PATCH` preservation of unset fields, `GET` verification, and `GET /v1/companies/company/external/{hrUserId}/` own HR bootstrap returning all 3 security fields.
    - `[API-SECCHECK-002]` (`@regression`) `POST /v1/orders/external/` inheritance of company security defaults verified via HR & CRM agent detail endpoints, plus `POST /v1/orders/order/{id}/clone/` preserving all 3 fields.
    - `[API-SECCHECK-003]` (`@regression`) Order-level overrides: `is_security_check_required: false` overriding company `true` (`can_apply: true` on `+2h`), partial contact override (`security_name` with `security_contact: ""`), and `PATCH /v1/orders/external/{id}/` toggling security fields.
    - `[API-SECCHECK-004]` (`@smoke`) Security-check lifecycle through the contractor `v2` endpoint with near-term shifts and a `+110h` shift, which allows for a weekend before the working-hour cutoff.
    - `[API-SECCHECK-009]` (`@smoke`) During a Kyiv weekend, verifies `can_apply` immediately before, at, and after 60 weekday hours from Monday 00:00, plus rejected and successful applications.
- **`security-check.negative.api.spec.ts`** (`@ds_api @prod_safe/@mutating @smoke/@regression @negative @security/@boundary`):
    - `[API-SECCHECK-005]` (`@prod_safe @regression @security`) OWASP API1/API2/API5 RBAC & BOLA matrix on `/v1/companies/company/{id}/` (`anon` 401, `hr` 403, `contractor` 403) and `/v1/companies/company/external/{hrUserId}/` (`agent` 403, `contractor` 403, `anon` 200 without `security_name`/`security_contact`).
    - `[API-SECCHECK-006]` (`@mutating @smoke @security`) Public data-leak regression guard (Journal #125370): recursive check confirming zero `security_name`/`security_contact` keys or sentinel values across all 6 public `v1`/`v2` endpoints for both `anon` and `contractor`.
    - `[API-SECCHECK-007]` (`@mutating @regression @boundary`) 60-hour enforcement & atomic mixed-batch rejection: `+2h`, `+59h`, and mixed `[+2h, +110h]` batches return `400` matching `applySecurityErrorSchema` with zero contractor shifts created.
    - `[API-SECCHECK-008]` (`@mutating @regression @boundary`) BVA & API8 fuzzing on `PATCH /v1/companies/company/{id}/`: 256-char `security_name` -> `400`, invalid boolean -> `400`, nil UUID -> `404`, SQLi/XSS/traversal probes -> zero `5xx` & zero server info leaks, with full company-state restoration.
