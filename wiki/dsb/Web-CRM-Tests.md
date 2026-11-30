# Web Tests — DSB CRM Cabinet

> Auto-generated from `tests/web/crm/specs/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Playwright Web UI тести DSB CRM-кабінету (оплати та рахунки).

## Зміст

- [`billing`](#billing)

---

<a id="billing"></a>

## DSB Billing & Invoices Web UI Tests (`#23169`)

### Run Commands

| Scenario                          | Command                                                                                                    |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Positive Billing Web UI (dev)     | `npm run run:tests -- crm --env=dev --spec="tests/web/crm/specs/billing/billing.positive.web.spec.ts"`     |
| Positive Billing Web UI (staging) | `npm run run:tests -- crm --env=staging --spec="tests/web/crm/specs/billing/billing.positive.web.spec.ts"` |
| Negative RBAC Web UI (dev)        | `npm run run:tests -- crm --env=dev --spec="tests/web/crm/specs/billing/billing.negative.web.spec.ts"`     |
| Negative RBAC Web UI (staging)    | `npm run run:tests -- crm --env=staging --spec="tests/web/crm/specs/billing/billing.negative.web.spec.ts"` |
| All DSB Billing Web UI tests      | `npm run run:tests -- crm --env=staging --spec=tests/web/crm/specs/billing`                                |

### Coverage

- **`billing.positive.web.spec.ts`**:
    - `[DSBCRM-BILLING-001]` Verifies `/billing` renders current period metrics, tier scale, backend payment profile (no hardcoded fallback), and snapshot cards with gross UAH total and `Оплачено`/`Не сплачено` badge (no `Прострочено`).
    - `[DSBCRM-BILLING-002]` Verifies search and period filter controls filter snapshot cards cleanly.
    - `[DSBCRM-BILLING-003]` Verifies `Рахунок` and `Звіт` buttons download valid `%PDF-` files (`rakhunok-*.pdf`, `zvit-*.pdf`) with `200 OK`.
- **`billing.negative.web.spec.ts`**:
    - `[DSBCRM-BILLING-004]` Verifies non-admin CRM Agent cannot access `/billing` or billing API data.

---
