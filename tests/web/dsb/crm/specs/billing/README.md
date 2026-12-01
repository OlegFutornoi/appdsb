# DSB Billing & Invoices Web UI Tests (`#23169`)

## Run Commands

| Scenario                          | Command                                                                                                        |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Positive Billing Web UI (dev)     | `npm run run:tests -- crm --env=dev --spec="tests/web/dsb/crm/specs/billing/billing.positive.web.spec.ts"`     |
| Positive Billing Web UI (staging) | `npm run run:tests -- crm --env=staging --spec="tests/web/dsb/crm/specs/billing/billing.positive.web.spec.ts"` |
| Negative RBAC Web UI (dev)        | `npm run run:tests -- crm --env=dev --spec="tests/web/dsb/crm/specs/billing/billing.negative.web.spec.ts"`     |
| Negative RBAC Web UI (staging)    | `npm run run:tests -- crm --env=staging --spec="tests/web/dsb/crm/specs/billing/billing.negative.web.spec.ts"` |
| All DSB Billing Web UI tests      | `npm run run:tests -- crm --env=staging --spec=tests/web/dsb/crm/specs/billing`                                |

## Coverage

- **`billing.positive.web.spec.ts`**:
    - `[DSBCRM-BILLING-001]` Verifies `/billing` renders current period metrics, tier scale, backend payment profile (no hardcoded fallback), and snapshot cards with gross UAH total and `Оплачено`/`Не сплачено` badge (no `Прострочено`).
    - `[DSBCRM-BILLING-002]` Verifies search and period filter controls filter snapshot cards cleanly.
    - `[DSBCRM-BILLING-003]` Verifies `Рахунок` and `Звіт` buttons download valid `%PDF-` files (`rakhunok-*.pdf`, `zvit-*.pdf`) with `200 OK`.
- **`billing.negative.web.spec.ts`**:
    - `[DSBCRM-BILLING-004]` Verifies non-admin CRM Agent cannot access `/billing` or billing API data.
