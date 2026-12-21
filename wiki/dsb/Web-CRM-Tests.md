# Web Tests — DSB CRM Cabinet

> Auto-generated from `tests/web/dsb/crm/specs/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Playwright Web UI тести DSB CRM-кабінету (оплати та рахунки, дашборд).

## Зміст

- [`billing`](#billing)
- [`dashboard`](#dashboard)
- [`promo-campaigns`](#promo-campaigns)
- [`shift-control`](#shift-control)

---

<a id="billing"></a>

## DSB Billing & Invoices Web UI Tests (`#23169`)

### Run Commands

| Scenario                          | Command                                                                                                        |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Positive Billing Web UI (dev)     | `npm run run:tests -- crm --env=dev --spec="tests/web/dsb/crm/specs/billing/billing.positive.web.spec.ts"`     |
| Positive Billing Web UI (staging) | `npm run run:tests -- crm --env=staging --spec="tests/web/dsb/crm/specs/billing/billing.positive.web.spec.ts"` |
| Negative RBAC Web UI (dev)        | `npm run run:tests -- crm --env=dev --spec="tests/web/dsb/crm/specs/billing/billing.negative.web.spec.ts"`     |
| Negative RBAC Web UI (staging)    | `npm run run:tests -- crm --env=staging --spec="tests/web/dsb/crm/specs/billing/billing.negative.web.spec.ts"` |
| All DSB Billing Web UI tests      | `npm run run:tests -- crm --env=staging --spec=tests/web/dsb/crm/specs/billing`                                |

### Coverage

- **`billing.positive.web.spec.ts`**:
    - `[DSBCRM-BILLING-001]` Verifies `/billing` renders current period metrics, tier scale, backend payment profile (no hardcoded fallback), and snapshot cards with gross UAH total and `Оплачено`/`Не сплачено` badge (no `Прострочено`).
    - `[DSBCRM-BILLING-002]` Verifies search and period filter controls filter snapshot cards cleanly.
    - `[DSBCRM-BILLING-003]` Verifies `Рахунок` and `Звіт` buttons download valid `%PDF-` files (`rakhunok-*.pdf`, `zvit-*.pdf`) with `200 OK`.
- **`billing.negative.web.spec.ts`**:
    - `[DSBCRM-BILLING-004]` Verifies non-admin CRM Agent cannot access `/billing` or billing API data.

---

<a id="dashboard"></a>

## DSB Dashboard Web UI Tests (`#23505` / `#23591` / `#23570`)

### Run Commands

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

### Coverage Summary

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

---

<a id="promo-campaigns"></a>

## DSB CRM Promo Campaigns Web Tests (`#23679`)

> **Source of Truth:** Redmine [#23679](https://redmine.eco-n-tech.co.uk/issues/23679) · Related [#23656](https://redmine.eco-n-tech.co.uk/issues/23656) · [#23671](https://redmine.eco-n-tech.co.uk/issues/23671)

### Run Commands

| Scenario / Suite                       | Command                                                                                                                                                                          |
| :------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full CRM Promo Campaigns suite (`dev`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/dsb/crm/specs/promo-campaigns --workers=1`                                      |
| Positive suite only (`dev`)            | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/dsb/crm/specs/promo-campaigns/promo-campaigns.positive.web.spec.ts --workers=1` |
| Negative / Security / Boundary (`dev`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/dsb/crm/specs/promo-campaigns/promo-campaigns.negative.web.spec.ts --workers=1` |
| Live read-only preview smoke (`prod`)  | `npm run run:tests -- --env=prod --spec=tests/web/dsb/crm/specs/promo-campaigns --tag=@prod_safe`                                                                                |

### Coverage Summary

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

---

<a id="shift-control"></a>

## DSB Tenant Admin Shift Control Web UI (`tests/web/dsb/crm/specs/shift-control/`)

> **Source of Truth:** Redmine [#23614](https://redmine.eco-n-tech.co.uk/issues/23614)

### Run Commands

| Scope / Scenario                         | Command                                                                                                                            |
| :--------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------- |
| Positive Shift Control Web suite (`dev`) | `npm run run:tests -- --env=dev --spec=tests/web/dsb/crm/specs/shift-control/shift-control.positive.web.spec.ts`                   |
| Negative Shift Control Web suite (`dev`) | `npm run run:tests -- --env=dev --spec=tests/web/dsb/crm/specs/shift-control/shift-control.negative.web.spec.ts`                   |
| All DSB CRM Web orders tests (`dev`)     | `npm run run:tests -- --env=dev --tag=@dsb_crm,@orders`                                                                            |
| Live CRM shift tabs                      | `npm run run:tests -- --env=prod --tag=@prod_safe --spec=tests/web/dsb/crm/specs/shift-control/shift-control.positive.web.spec.ts` |

### Coverage Summary

- **`shift-control.positive.web.spec.ts`** (`[DSBCRM-SHIFTCTRL-001]`–`[DSBCRM-SHIFTCTRL-003]`, `[DSBCRM-SHIFTCTRL-006]`): Sidebar navigation to `/shifts`, `Активні`/`Архівні` tab counts vs API, zero create-shift/order controls, `Фільтри` (`Не відпрацьовані`, `Очікують підтвердження`, `Очистити всі`), Shift Detail Drawer button states (`Підтвердити зміну` & `Відхилити` enabled, `Коригувати час` disabled) & pending deadline text, «Підтвердження зміни» modal approval flipping SVG crosses (`#CD0937`) to checkmarks (`#07A960`), custom worked time/break entry on `Start / no end` (`working`), and Drawer `Відхилити` (`compliance`) with dual UI+API persistence verification.
- **`shift-control.negative.web.spec.ts`** (`[DSBCRM-SHIFTCTRL-004]`–`[DSBCRM-SHIFTCTRL-005]`): Unauthenticated `/shifts` redirect to `/login` with zero data leak, and invalid modal time/break validation preserving `miss_work`.

---
