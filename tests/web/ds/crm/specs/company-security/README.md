# DS CRM Company Security Check Web UI Tests (`#23557`, `#23556`)

> **Source of Truth:** Redmine [#23557](https://redmine.eco-n-tech.co.uk/issues/23557) & [#23556](https://redmine.eco-n-tech.co.uk/issues/23556) (`CRM_WEB_URL/companies/{id}` Security block & Create Company form).

## Run Commands

| Scenario / Suite                                                      | Command                                                                                                                |
| :-------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------- |
| All CRM Company Security Web tests on Dev (incl. `@mutating`)         | `npm run run:tests -- --env=dev --spec=tests/web/ds/crm/specs/company-security`                                        |
| Hybrid API+UI Moderation & Security Check Gate (`[CRM-SECCHECK-003]`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm -g "CRM-SECCHECK-003" --headed` |
| All CRM Company Security Web tests on Staging                         | `npm run run:tests -- --env=staging --spec=tests/web/ds/crm/specs/company-security`                                    |
| Read-only negative/security guard on Dev (`@prod_safe`)               | `npm run run:tests -- --env=dev --spec=tests/web/ds/crm/specs/company-security/company-security.negative.web.spec.ts`  |

## Coverage Summary

- **`company-security.positive.web.spec.ts`**:
    - `[CRM-SECCHECK-001]` (`@mutating @smoke`, non-`@prod`) Edits the company Security block (`is_security_check_required`, `security_name`, `security_contact`), verifies `PATCH` (multipart/form-data) returns `200`, confirms persistence after page reload & via API, verifies toggling the checkbox off preserves contacts, verifies the checkbox on the Create Company form, and restores the original company snapshot in `finally`.
    - `[CRM-SECCHECK-003]` (`@mutating @smoke`, Hybrid API+UI) Seeds company security check + unverified contractor + HR order via API, approves the order on CRM Moderation UI (`/orders`), applies contractor via API into `security_check`, verifies on `/activeOrders` UI that **`На перевірці СБ`** appears and the main **`Підтвердити`** button is **disabled**, confirms Security Check inside the UI accordion (`POST confirm-security-check` 200), verifies the main **`Підтвердити`** button **unlocks**, and verifies backend status transition + full API cleanup.
- **`company-security.negative.web.spec.ts`**:
    - `[CRM-SECCHECK-002]` (`@prod_safe @security`, non-`@prod` until Release V23 deploys) Verifies unauthenticated `/companies/{id}` redirects to `/login` hiding the Security block, and clicking `Скасувати` after editing draft fields fires zero `PATCH`/`PUT` requests and leaves company security unchanged.
