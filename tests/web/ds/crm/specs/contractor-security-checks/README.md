# DS CRM Contractor Security Checks Web (`#23694`)

> **Source of Truth:** Redmine [#23694](https://redmine.eco-n-tech.co.uk/issues/23694)

## Run Commands

| Scenario / Suite         | Command                                                                                                                                           |
| :----------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| Full feature (`dev`)     | `npm run run:tests -- crm --env=dev --spec=tests/web/ds/crm/specs/contractor-security-checks`                                                     |
| Full feature (`staging`) | `npm run run:tests -- crm --env=staging --spec=tests/web/ds/crm/specs/contractor-security-checks`                                                 |
| Positive specs only      | `npm run run:tests -- crm --env=staging --spec=tests/web/ds/crm/specs/contractor-security-checks/contractor-security-checks.positive.web.spec.ts` |
| Negative spec only       | `npm run run:tests -- crm --env=staging --spec=tests/web/ds/crm/specs/contractor-security-checks/contractor-security-checks.negative.web.spec.ts` |
| Single case by ID        | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts tests/web/ds/crm/specs/contractor-security-checks -g CRM-CSB-005`          |

## Coverage Summary

### `contractor-security-checks.positive.web.spec.ts`

- `[CRM-CSB-001]` Add `Пройдено` check via modal → `POST` 2xx, card visible, persisted in API.
- `[CRM-CSB-002]` Click card → edit to `Не пройдено` with confirmation dialog → `PATCH` 200, comment preserved, SB shift refused.
- `[CRM-CSB-003]` Displays `На перевірці` and `Прострочено` badges (GET mocked once for `AQATEST` with `valid_until=null`) and renews check to `Пройдено` via real `PATCH`.
- `[CRM-CSB-005]` Editing only `check_date` and `comment` sends `PATCH` without `status`, skips confirm dialog, preserves `pending` status, and updates card + API.

### `contractor-security-checks.negative.web.spec.ts`

- `[CRM-CSB-004]` Add modal requires company; edit modal has no delete button; cancelling `Не пройдено` confirmation sends no `PATCH`.
