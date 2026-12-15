# DS CRM Manual Security Check Web UI Tests (`#23593`)

> **Source of Truth:** Redmine [#23593](https://redmine.eco-n-tech.co.uk/issues/23593) (related: [#23302](https://redmine.eco-n-tech.co.uk/issues/23302), [#23557](https://redmine.eco-n-tech.co.uk/issues/23557)).

## Run Commands

| Scenario                         | Command                                                                                                                                              |
| :------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full suite (`dev`)               | `npm run run:tests -- crm --env=dev --spec="tests/web/ds/crm/specs/manual-security-check"`                                                           |
| Positive suite only (`dev`)      | `npm run run:tests -- crm --env=dev --spec="tests/web/ds/crm/specs/manual-security-check/manual-security-check.positive.web.spec.ts"`                |
| Negative auth guard only (`dev`) | `npm run run:tests -- crm --env=dev --spec="tests/web/ds/crm/specs/manual-security-check/manual-security-check.negative.web.spec.ts"`                |
| Smoke tests only (`dev`)         | `npm run run:tests -- crm --env=dev --tag=@smoke --spec="tests/web/ds/crm/specs/manual-security-check"`                                              |
| Direct Playwright run (`dev`)    | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm "tests/web/ds/crm/specs/manual-security-check/*.web.spec.ts"` |

## Coverage

- **`manual-security-check.positive.web.spec.ts`** (`@ds_crm @mutating @smoke/@regression @positive @orders`, Hybrid API+UI):
    - `[CRM-MANUALSEC-001]` (`@smoke`) On `/activeOrders`, verifies `На перевірці СБ` disables main `Підтвердити`, manual `Підтвердити` fires `POST confirm-security-check` (`200`) and unlocks main `Підтвердити`, and clicking main `Підтвердити` fires `PATCH open-shift` (`200`) persisting `assigned`.
    - `[CRM-MANUALSEC-002]` (`@smoke`) On `/activeOrders`, expands `На перевірці СБ`, clicks `Відхилити`, verifies `POST reject-security-check` (`200`), and confirms backend shift transitions to `refused`.
    - `[CRM-MANUALSEC-003]` (`@regression`) Verifies non-SB decoy order (`is_security_check_required=false`) renders no `На перевірці СБ` block and keeps main `Підтвердити` enabled.
- **`manual-security-check.negative.web.spec.ts`** (`@ds_crm @prod_safe @regression @negative @security @orders`):
    - `[CRM-MANUALSEC-004]` (`@prod_safe`) Verifies unauthenticated `/activeOrders` redirects to `/login` with zero protected apply-request data leaked.
