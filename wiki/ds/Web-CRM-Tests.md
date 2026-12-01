# Web Tests — CRM Cabinet

> Auto-generated from `tests/web/crm/specs/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Playwright Web UI тести кабінету менеджера / агента (CRM).

## Зміст

- [`dashboard`](#dashboard)
- [`order-deeplink`](#order-deeplink)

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

<a id="order-deeplink"></a>

## DS CRM Order Deeplink Web UI Tests (`#23513`)

> **Source of Truth:** Redmine [#23513](https://redmine.eco-n-tech.co.uk/issues/23513) (`CRM_WEB_URL/activeOrders` → Active Orders header deeplink & copy button).

### Run Commands

| Scenario / Suite                            | Command                                                        |
| :------------------------------------------ | :------------------------------------------------------------- |
| All CRM Order Deeplink Web tests (`dev`)    | `npm run run:tests -- --env=dev --grep="CRM-DEEPLINK"`         |
| Positive UI & clipboard tests only (`dev`)  | `npm run run:tests -- --env=dev --grep="CRM-DEEPLINK-00[1-5]"` |
| Negative, BVA & security tests only (`dev`) | `npm run run:tests -- --env=dev --grep="CRM-DEEPLINK-00[6-8]"` |

### Coverage Summary

- **`order-deeplink.positive.web.spec.ts`**
    - `[CRM-DEEPLINK-001]` Verifies active order with `deeplink` renders `.order-deeplink__field`, read-only `input[aria-label="Deeplink"]` matching live API, and `Копіювати` button with zero runtime errors.
    - `[CRM-DEEPLINK-002]` Verifies clicking `Копіювати` copies the exact full untruncated URL to clipboard and shows `Скопійовано!` toast.
    - `[CRM-DEEPLINK-003]` (`@mutating`) Seeds a fresh active order (before Netpeak export, `deeplink: ""`), verifies the deeplink block is hidden and only `Order <form_number>` renders, and cleans up via `CleanupRegistry`.
    - `[CRM-DEEPLINK-004]` (`@mutating`) Verifies switching across orders (`with` → freshly seeded `without` → `other with`) updates the header cleanly with zero stale URL carry-over, and cleans up.
    - `[CRM-DEEPLINK-005]` Verifies layout stability (bounding-box non-overlap, CSS truncation, zero runtime errors) across `1440px`, `1280px`, `1024px` viewports and read-only input protection.
- **`order-deeplink.negative.web.spec.ts`**
    - `[CRM-DEEPLINK-006]` BVA payloads (`""`, `"   "`, `null`, missing key, 1-char, 2048-char URL) render safely without runtime errors or overflow.
    - `[CRM-DEEPLINK-007]` XSS payload inside `deeplink` does not execute script; `navigator.clipboard.writeText` rejection causes zero uncaught page errors.
    - `[CRM-DEEPLINK-008]` Unauthenticated navigation to `/activeOrders` redirects to `/login` without exposing order data.

---
