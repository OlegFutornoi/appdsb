# DSB Dashboard Web UI Tests (`#23505` / `#23591` / `#23570`)

## Run Commands

| Scenario / Suite                               | Command                                                                                                                                                         |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full Dashboard Web suite (`dev`)               | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/dsb/crm/specs/dashboard`                                       |
| Part 3 positive FE Guard & Exports (`dev`)     | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/dsb/crm/specs/dashboard/dashboard.positive.web.spec.ts`        |
| Part 3 negative Auth Redirect (`dev`)          | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/dsb/crm/specs/dashboard/dashboard.negative.web.spec.ts`        |
| `#23591` Pending & Refused positive (`dev`)    | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/dsb/crm/specs/dashboard/pending-rejected.positive.web.spec.ts` |
| `#23591` Pending & Refused negative (`dev`)    | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/dsb/crm/specs/dashboard/pending-rejected.negative.web.spec.ts` |
| `#23570` Funnel `with_worked` positive (`dev`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/dsb/crm/specs/dashboard/with-worked.positive.web.spec.ts`      |
| `#23570` Funnel `with_worked` negative (`dev`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/dsb/crm/specs/dashboard/with-worked.negative.web.spec.ts`      |
| Fast FE Smoke via runner (`dev`)               | `npm run run:tests -- crm --env=dev --tag=@dsb_crm,@smoke`                                                                                                      |
| DSBCRM-DASH-007 live reads                     | `npm run run:tests -- --env=prod --tag=@prod_safe --spec=tests/web/dsb/crm/specs/dashboard/pending-rejected.positive.web.spec.ts`                               |

## Coverage Summary

- **`dashboard.positive.web.spec.ts`** (`[DSBCRM-DASH-001..005]`, `@prod_safe`; `@smoke` on `001`, `002`, `005`):
    - `[DSBCRM-DASH-001]` Fast single-session FE smoke across **«Зміни»** and **«Персонал»**: zero `pageerror` / `console.error` / dashboard API `>= 400`, Shift Funnel legends (`#23494`), KPI `Відпрацьовано` intact, 4 segments in «Куди зникають зміни» without «Відпрацьовано», «Замовлення по магазинам» dropdown removed, and all 4 «Вивантажити» buttons visible.
    - `[DSBCRM-DASH-002]` Period preset filter reload smoke (`7 дн.` → `30 дн.`) with zero runtime errors.
    - `[DSBCRM-DASH-003]` UI vs live intercepted API descending ranking parity across all 3 blocks («Зміни → Магазини», «Персонал → Встановлення по магазинах», «Персонал → Встановлення по посадах»).
    - `[DSBCRM-DASH-004]` Real browser XLSX download verification for all 4 «Вивантажити» buttons (filenames, sheet names, Row 4 headers, non-empty data rows, text-stored `+380...` phones).
    - `[DSBCRM-DASH-005]` Multi-viewport (`1440px`, `1024px`, `768px`) polled horizontal scroll check on `DashboardStaffTable` (`scrollLeft > 0`) without page-level overflow.
- **`dashboard.negative.web.spec.ts`** (`[DSBCRM-DASH-006]`, `@prod_safe`, `@security`):
    - `[DSBCRM-DASH-006]` Unauthenticated visitor is redirected to `/login` and cannot load tenant dashboard data.
- **`pending-rejected.positive.web.spec.ts`** (`[DSBCRM-DASH-007..009]`, `#23591`):
    - `[DSBCRM-DASH-007]` (`@prod_safe`, `@smoke`) Verifies renamed table «Відгуки чекають підтвердження або Відхилені» (legacy «Відгуки без рішень» absent) and 7 columns (`Статус`, `Користувач`, `Причина відміни`) for both Tenant Admin and Agent with zero runtime errors.
    - `[DSBCRM-DASH-008]` (`@mutating`) Live BE→FE parity: creates `applied` shift → verifies funnel badge «відхилені або непідтверджені», `Чекає N дн.`, and `—` in `Користувач`/`Причина відміни` → refuses as Agent → reloads and verifies `Відхилено ДД.ММ.РРРР ГГ:хх` (`Europe/Kyiv`), actor ПІБ in `Користувач`, and `reason` (or `—`).
    - `[DSBCRM-DASH-009]` (`@prod_safe`) Verifies 7-column UI rendering across `applied`, all `rejected_by` roles, `Система`/`автоматично`, `reason` text & `null`→`—`, Kyiv timezone formatting, and XSS escaping in both `full_name` and `reason`.
- **`pending-rejected.negative.web.spec.ts`** (`[DSBCRM-DASH-010..011]`, `[DSBCRM-DASH-015]`, `#23591`, `@prod_safe`):
    - `[DSBCRM-DASH-010]` Unauthenticated visitor redirected to `/login` without loading `/pending/`.
    - `[DSBCRM-DASH-011]` Empty state & responsive check (`1024px`, `768px`) without page-level horizontal overflow or runtime errors.
    - `[DSBCRM-DASH-015]` Populated 7-column table with long `full_name` and `reason` keeps horizontal overflow `<= 2px` at `1024px` and `768px`.
- **`with-worked.positive.web.spec.ts`** (`[DSBCRM-DASH-012..013]`, `#23570`):
    - `[DSBCRM-DASH-012]` (`@prod_safe`, `@smoke`) Network-to-UI parity for both Tenant Admin and Agent: verifies «Відпрацьовано змін» and «Підтверджено керуючим» labels & counts match live API `funnel.with_worked` / `funnel.with_rated` with `with_worked >= with_rated`, no `>100%` anomaly, and zero runtime errors.
    - `[DSBCRM-DASH-013]` (`@mutating`) Hybrid API + UI (`#23510`): captures baseline UI counts on `/` (`7 дн.`), seeds a same-day direct-`agreed` shift via API + Django Admin (no `completed` transition), reloads `/` and verifies exact `+1` UI & API delta on both stages without `>100%` anomaly, cleaning up in `afterEach`.
- **`with-worked.negative.web.spec.ts`** (`[DSBCRM-DASH-014]`, `#23570`, `@prod_safe`, `@security`):
    - `[DSBCRM-DASH-014]` Unauthenticated visitor is redirected to `/login` with zero leaked dashboard funnel data.
