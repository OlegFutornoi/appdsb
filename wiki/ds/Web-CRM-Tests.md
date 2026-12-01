# Web Tests — CRM Cabinet

> Auto-generated from `tests/web/crm/specs/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Playwright Web UI тести кабінету менеджера / агента (CRM).

## Зміст

- [`dashboard`](#dashboard)

---

<a id="dashboard"></a>

## DSB Dashboard Part 3 Web UI Tests (`#23505`)

### Run Commands

| Scenario / Suite                    | Command                                                                                                                                              |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full Dashboard Web suite (`dev`)    | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/crm/specs/dashboard`                                |
| Positive FE Guard & Exports (`dev`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/crm/specs/dashboard/dashboard.positive.web.spec.ts` |
| Negative Auth Redirect (`dev`)      | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/crm/specs/dashboard/dashboard.negative.web.spec.ts` |
| Fast FE Smoke via runner (`dev`)    | `npm run run:tests -- crm --env=dev --tag=@dsb_crm,@smoke`                                                                                           |

### Coverage Summary

- **`dashboard.positive.web.spec.ts`** (`[DSBCRM-DASH-001..005]`, `@prod_safe`; `@smoke` on `001`, `002`, `005`):
    - `[DSBCRM-DASH-001]` Fast single-session FE smoke across **«Зміни»** and **«Персонал»**: zero `pageerror` / `console.error` / dashboard API `>= 400`, Shift Funnel legends (`#23494`), KPI `Відпрацьовано` intact, 4 segments in «Куди зникають зміни» without «Відпрацьовано», «Замовлення по магазинам» dropdown removed, and all 4 «Вивантажити» buttons visible.
    - `[DSBCRM-DASH-002]` Period preset filter reload smoke (`7 дн.` → `30 дн.`) with zero runtime errors.
    - `[DSBCRM-DASH-003]` UI vs live intercepted API descending ranking parity across all 3 blocks («Зміни → Магазини», «Персонал → Встановлення по магазинах», «Персонал → Встановлення по посадах»).
    - `[DSBCRM-DASH-004]` Real browser XLSX download verification for all 4 «Вивантажити» buttons (filenames, sheet names, Row 4 headers, non-empty data rows, text-stored `+380...` phones).
    - `[DSBCRM-DASH-005]` Multi-viewport (`1440px`, `1024px`, `768px`) polled horizontal scroll check on `DashboardStaffTable` (`scrollLeft > 0`) without page-level overflow.
- **`dashboard.negative.web.spec.ts`** (`[DSBCRM-DASH-006]`, `@prod_safe`, `@security`):
    - `[DSBCRM-DASH-006]` Unauthenticated visitor is redirected to `/login` and cannot load tenant dashboard data.

---
