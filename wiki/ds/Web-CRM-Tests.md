# Web Tests — DS CRM Cabinet

> Auto-generated from `tests/web/ds/crm/specs/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Playwright Web UI тести DS CRM-кабінету менеджера / агента.

## Зміст

- [`company-security`](#company-security)
- [`contractor-security-checks`](#contractor-security-checks)
- [`manual-security-check`](#manual-security-check)
- [`order-cancel-guard`](#order-cancel-guard)
- [`order-clone`](#order-clone)
- [`order-deeplink`](#order-deeplink)
- [`order-lunch`](#order-lunch)
- [`order-search`](#order-search)
- [`order-shift-rates`](#order-shift-rates)
- [`shift-queue`](#shift-queue)
- [`withdrawn-apply-requests`](#withdrawn-apply-requests)

---

<a id="company-security"></a>

## DS CRM Company Security Check Web UI Tests (`#23557`, `#23556`)

> **Source of Truth:** Redmine [#23557](https://redmine.eco-n-tech.co.uk/issues/23557) & [#23556](https://redmine.eco-n-tech.co.uk/issues/23556) (`CRM_WEB_URL/companies/{id}` Security block & Create Company form).

### Run Commands

| Scenario / Suite                                                      | Command                                                                                                                |
| :-------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------- |
| All CRM Company Security Web tests on Dev (incl. `@mutating`)         | `npm run run:tests -- --env=dev --spec=tests/web/ds/crm/specs/company-security`                                        |
| Hybrid API+UI Moderation & Security Check Gate (`[CRM-SECCHECK-003]`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm -g "CRM-SECCHECK-003" --headed` |
| All CRM Company Security Web tests on Staging                         | `npm run run:tests -- --env=staging --spec=tests/web/ds/crm/specs/company-security`                                    |
| Read-only negative/security guard on Dev (`@prod_safe`)               | `npm run run:tests -- --env=dev --spec=tests/web/ds/crm/specs/company-security/company-security.negative.web.spec.ts`  |

### Coverage Summary

- **`company-security.positive.web.spec.ts`**:
    - `[CRM-SECCHECK-001]` (`@mutating @smoke`, non-`@prod`) Edits the company Security block (`is_security_check_required`, `security_name`, `security_contact`), verifies `PATCH` (multipart/form-data) returns `200`, confirms persistence after page reload & via API, verifies toggling the checkbox off preserves contacts, verifies the checkbox on the Create Company form, and restores the original company snapshot in `finally`.
    - `[CRM-SECCHECK-003]` (`@mutating @smoke`, Hybrid API+UI) Seeds company security check + unverified contractor + HR order via API, approves the order on CRM Moderation UI (`/orders`), applies contractor via API into `security_check`, verifies on `/activeOrders` UI that **`На перевірці СБ`** appears and the main **`Підтвердити`** button is **disabled**, confirms Security Check inside the UI accordion (`POST confirm-security-check` 200), verifies the main **`Підтвердити`** button **unlocks**, and verifies backend status transition + full API cleanup.
- **`company-security.negative.web.spec.ts`**:
    - `[CRM-SECCHECK-002]` (`@prod_safe @security`, non-`@prod` until Release V23 deploys) Verifies unauthenticated `/companies/{id}` redirects to `/login` hiding the Security block, and clicking `Скасувати` after editing draft fields fires zero `PATCH`/`PUT` requests and leaves company security unchanged.

---

<a id="contractor-security-checks"></a>

## DS CRM Contractor Security Checks Web (`#23694`)

> **Source of Truth:** Redmine [#23694](https://redmine.eco-n-tech.co.uk/issues/23694)

### Run Commands

| Scenario / Suite         | Command                                                                                                                                           |
| :----------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| Full feature (`dev`)     | `npm run run:tests -- crm --env=dev --spec=tests/web/ds/crm/specs/contractor-security-checks`                                                     |
| Full feature (`staging`) | `npm run run:tests -- crm --env=staging --spec=tests/web/ds/crm/specs/contractor-security-checks`                                                 |
| Positive specs only      | `npm run run:tests -- crm --env=staging --spec=tests/web/ds/crm/specs/contractor-security-checks/contractor-security-checks.positive.web.spec.ts` |
| Negative spec only       | `npm run run:tests -- crm --env=staging --spec=tests/web/ds/crm/specs/contractor-security-checks/contractor-security-checks.negative.web.spec.ts` |
| Single case by ID        | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts tests/web/ds/crm/specs/contractor-security-checks -g CRM-CSB-005`          |

### Coverage Summary

#### `contractor-security-checks.positive.web.spec.ts`

- `[CRM-CSB-001]` Add `Пройдено` check via modal → `POST` 2xx, card visible, persisted in API.
- `[CRM-CSB-002]` Click card → edit to `Не пройдено` with confirmation dialog → `PATCH` 200, comment preserved, SB shift refused.
- `[CRM-CSB-003]` Displays `На перевірці` and `Прострочено` badges (GET mocked once for `AQATEST` with `valid_until=null`) and renews check to `Пройдено` via real `PATCH`.
- `[CRM-CSB-005]` Editing only `check_date` and `comment` sends `PATCH` without `status`, skips confirm dialog, preserves `pending` status, and updates card + API.

#### `contractor-security-checks.negative.web.spec.ts`

- `[CRM-CSB-004]` Add modal requires company; edit modal has no delete button; cancelling `Не пройдено` confirmation sends no `PATCH`.

---

<a id="manual-security-check"></a>

## DS CRM Manual Security Check Web UI Tests (`#23593`)

> **Source of Truth:** Redmine [#23593](https://redmine.eco-n-tech.co.uk/issues/23593) (related: [#23302](https://redmine.eco-n-tech.co.uk/issues/23302), [#23557](https://redmine.eco-n-tech.co.uk/issues/23557)).

### Run Commands

| Scenario                         | Command                                                                                                                                              |
| :------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full suite (`dev`)               | `npm run run:tests -- crm --env=dev --spec="tests/web/ds/crm/specs/manual-security-check"`                                                           |
| Positive suite only (`dev`)      | `npm run run:tests -- crm --env=dev --spec="tests/web/ds/crm/specs/manual-security-check/manual-security-check.positive.web.spec.ts"`                |
| Negative auth guard only (`dev`) | `npm run run:tests -- crm --env=dev --spec="tests/web/ds/crm/specs/manual-security-check/manual-security-check.negative.web.spec.ts"`                |
| Smoke tests only (`dev`)         | `npm run run:tests -- crm --env=dev --tag=@smoke --spec="tests/web/ds/crm/specs/manual-security-check"`                                              |
| Direct Playwright run (`dev`)    | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm "tests/web/ds/crm/specs/manual-security-check/*.web.spec.ts"` |

### Coverage

- **`manual-security-check.positive.web.spec.ts`** (`@ds_crm @mutating @smoke/@regression @positive @orders`, Hybrid API+UI):
    - `[CRM-MANUALSEC-001]` (`@smoke`) On `/activeOrders`, verifies `На перевірці СБ` disables main `Підтвердити`, manual `Підтвердити` fires `POST confirm-security-check` (`200`) and unlocks main `Підтвердити`, and clicking main `Підтвердити` fires `PATCH open-shift` (`200`) persisting `assigned`.
    - `[CRM-MANUALSEC-002]` (`@smoke`) On `/activeOrders`, expands `На перевірці СБ`, clicks `Відхилити`, verifies `POST reject-security-check` (`200`), and confirms backend shift transitions to `refused`.
    - `[CRM-MANUALSEC-003]` (`@regression`) Verifies non-SB decoy order (`is_security_check_required=false`) renders no `На перевірці СБ` block and keeps main `Підтвердити` enabled.
- **`manual-security-check.negative.web.spec.ts`** (`@ds_crm @prod_safe @regression @negative @security @orders`):
    - `[CRM-MANUALSEC-004]` (`@prod_safe`) Verifies unauthenticated `/activeOrders` redirects to `/login` with zero protected apply-request data leaked.

---

<a id="order-cancel-guard"></a>

## Order Cancel & Worked-Shift Guard (DS CRM Web)

> **Source of Truth:** Redmine [#23615](https://redmine.eco-n-tech.co.uk/issues/23615)

### Run Commands

| Scope / Case                              | Command                                                                                                                                                                   |
| :---------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Full CRM Web feature suite (`dev`)        | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/ds/crm/specs/order-cancel-guard/`                                        |
| Negative V1 delete guard (`001`)          | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/ds/crm/specs/order-cancel-guard/order-cancel-guard.negative.web.spec.ts` |
| Positive B7 live-shift visibility (`002`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/ds/crm/specs/order-cancel-guard/order-cancel-guard.positive.web.spec.ts` |

### Coverage Summary

- **`order-cancel-guard.negative.web.spec.ts`** (`[CRM-ORDERCANCEL-001]`): Hybrid API+UI verification (`V1`) that removing a protected `agreed` shift in CRM edit UI rejects with HTTP `400`, displays an error notification, preserves the shift, and triggers zero runtime errors.
- **`order-cancel-guard.positive.web.spec.ts`** (`[CRM-ORDERCANCEL-002]`): Hybrid API+UI verification (`B7`) that cancelling an order containing a live `working` contractor shift in CRM Web UI preserves the shift with zero uncaught runtime/API errors.

---

<a id="order-clone"></a>

## DS CRM Order Clone Web UI Tests (`#23572`)

> **Source of Truth:** Redmine [#23572](https://redmine.eco-n-tech.co.uk/issues/23572) (`CRM_WEB_URL/activeOrders` → «Клонувати» button).

### Run Commands

| Scenario / Suite                                         | Command                                                                        |
| :------------------------------------------------------- | :----------------------------------------------------------------------------- |
| All CRM Order Clone Web tests on Dev (incl. `@mutating`) | `npm run run:tests -- --env=dev --spec=tests/web/ds/crm/specs/order-clone`     |
| All CRM Order Clone Web tests on Staging                 | `npm run run:tests -- --env=staging --spec=tests/web/ds/crm/specs/order-clone` |
| PROD-safe read-only guard (`@prod`)                      | `npm run run:tests -- --env=prod --spec=tests/web/ds/crm/specs/order-clone`    |

### Coverage Summary

- **`order-clone.positive.web.spec.ts`**:
    - `[CRM-CLONE-001]` (`@mutating @smoke`, non-`@prod`) Seeds an open active order (`is_open: true`), opens it in CRM `/activeOrders`, clicks «Клонувати», intercepts `POST /v1/orders/order/{id}/clone/` (`201`), verifies the cloned order preserves `is_open: true`, `name`, and `hourly_rate` via API with zero runtime errors, and cleans up both orders.
- **`order-clone.negative.web.spec.ts`**:
    - `[CRM-CLONE-002]` (`@prod @prod_safe @security`) Verifies unauthenticated `/activeOrders` redirects to `/login` with «Клонувати» hidden, and an authenticated CRM agent sees an enabled «Клонувати» button on an open active order with zero runtime errors.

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

<a id="order-lunch"></a>

## DS CRM Order Lunch

### Run Commands

| Scenario           | Command                                                                                                                                                   |
| :----------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lunch details, dev | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts --project=crm tests/web/ds/crm/specs/order-lunch/order-lunch.positive.web.spec.ts` |

### Coverage Summary

CRM-LUNCH-001 edits a seeded order and checks the PATCH payload and stored fields. CRM-LUNCH-003 seeds three orders through API and checks lunch details on desktop and mobile viewports.

---

<a id="order-search"></a>

## DS CRM Order Search & Filters Web UI Tests (`#23585`, `#23536`)

> **Source of Truth:** Redmine [#23585](https://redmine.eco-n-tech.co.uk/issues/23585) & [#23536](https://redmine.eco-n-tech.co.uk/issues/23536).

### Run Commands

| Scenario / Suite                                          | Command                                                                                         |
| :-------------------------------------------------------- | :---------------------------------------------------------------------------------------------- |
| All CRM Order Search Web tests on Dev (incl. `@mutating`) | `npm run run:tests -- --env=dev --spec=tests/web/ds/crm/specs/order-search`                     |
| All CRM Order Search Web tests on Staging                 | `npm run run:tests -- --env=staging --spec=tests/web/ds/crm/specs/order-search`                 |
| PROD-safe read-only suite (`@prod`)                       | `npm run run:tests -- --env=prod --spec=tests/web/ds/crm/specs/order-search`                    |
| Positive smoke only (`CRM-ORDERSEARCH-001`)               | `npm run run:tests -- --env=prod --tag=@prod,@smoke --spec=tests/web/ds/crm/specs/order-search` |

### Coverage Summary

- **`order-search.positive.web.spec.ts`**:
    - `[CRM-ORDERSEARCH-001]` (`@prod @prod_safe @smoke`) Verifies default `Активні` filter + search by title, company, and address sends `is_open=true&status=active&search=...`, returns only `active` orders, renders the target card, and has zero runtime errors.
    - `[CRM-ORDERSEARCH-002]` (`@prod @prod_safe`) Exercises the core filter matrix (`На паузі`, `Архівні`, multi-status `Активні + На паузі`, date preset `Сьогодні`, chip close `×`, `Очистити всі`, and clear search) verifying network query parity, UI chip sync, and zero leaked statuses.
    - `[CRM-ORDERSEARCH-003]` (`@mutating`, non-`@prod`) Deterministic `#23585` UI regression guard: seeds `active`, `paused`, and `cancelled` orders with `is_open=true` and one shared token; proves `Активні` shows only active, `На паузі` shows only paused, multi-status excludes `cancelled`, and `Очистити всі` never leaks `cancelled`.
    - `[CRM-ORDERSEARCH-005]` (`@prod @prod_safe`) Verifies unapplied filter draft dismissal (closing popover without «Застосувати»), `Завтра` & `Свій період` custom calendar range picker, tab-switch persistence (`Ордери` ↔ `Відгуки`), and «Показати більше» (`offset=20`) pagination filter preservation.
    - `[CRM-ORDERSEARCH-006]` (`@mutating`, non-`@prod`) Deterministic `Архівні` isolation + date-end cutoff: seeds `active` (ending today), `archived`, and `cancelled` orders with `is_open=true` and shared token; proves `Архівні` isolates only archived orders and `Активні` + `Завтра` cuts off active orders outside the selected end-date window.
- **`order-search.negative.web.spec.ts`**:
    - `[CRM-ORDERSEARCH-004]` (`@prod @prod_safe`) Verifies unauthenticated `/activeOrders` redirect to `/login`, non-matching and special-character search inputs preserve `status=active`, return `0` items, and cause zero runtime errors.

---

<a id="order-shift-rates"></a>

## DS CRM — Order Shift Rates (#23603)

### Run Commands

| Scenario                           | Command                                                                                                                    |
| :--------------------------------- | :------------------------------------------------------------------------------------------------------------------------- |
| Full CRM shift rates suite (`dev`) | `TEST_ENV=dev npx playwright test tests/web/ds/crm/specs/order-shift-rates --workers=1`                                    |
| Positive suite only (`dev`)        | `TEST_ENV=dev npx playwright test tests/web/ds/crm/specs/order-shift-rates/crmShiftRates.positive.web.spec.ts --workers=1` |
| Negative & boundary suite (`dev`)  | `TEST_ENV=dev npx playwright test tests/web/ds/crm/specs/order-shift-rates/crmShiftRates.negative.web.spec.ts --workers=1` |
| Smoke pilot (`CRM-SHIFTRATE-001`)  | `TEST_ENV=dev npx playwright test tests/web/ds/crm/specs/order-shift-rates -g "CRM-SHIFTRATE-001"`                         |

### Coverage Summary

- **Source of Truth:** [Redmine #23603](https://redmine.eco-n-tech.co.uk/issues/23603)
- `crmShiftRates.positive.web.spec.ts`:
    - `[CRM-SHIFTRATE-001]` Desktop (`1440×900`) «Оплата» renders per-interval rates for multi-rate `D1` and single-rate `D2`.
    - `[CRM-SHIFTRATE-002]` Mobile (`390×844`) «Оплата» renders identical intervals without horizontal overflow.
    - `[CRM-SHIFTRATE-003]` Editing an interval rate sends `shift_cost` in `PATCH` for all shifts of that interval (`D1` & `D3`) and persists in backend.
    - `[CRM-SHIFTRATE-004]` Adding a new shift time adds a new interval rate input and persists; `Скасувати` reverts edits without firing `PATCH`.
    - `[CRM-SHIFTRATE-005]` CRM Sidebar (desktop + mobile) shows rate range (`D1`) and single rate (`D2`); Premoderation (`/orders`) shows `D5` rate without sorting.
- `crmShiftRates.negative.web.spec.ts`:
    - `[CRM-SHIFTRATE-006]` BVA rate validation: `1` and `9999` succeed; `10000`, `200.5`, `abc`, `0` are rejected or block `PATCH`.
    - `[CRM-SHIFTRATE-007]` Empty rate on a newly added shift interval blocks `PATCH` and leaves DB unchanged.
    - `[CRM-SHIFTRATE-008]` Unauthenticated guest redirects from `/activeOrders` to `/login`; XSS payload in search does not execute.

---

<a id="shift-queue"></a>

## DS CRM Shift Queue Demo E2E Tests (`#23595`)

> **Source of Truth:** Redmine [#23595](https://redmine.eco-n-tech.co.uk/issues/23595).

### Run Commands

| Scope / Scenario                                        | Command                                                                                                                                              |
| :------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------- |
| Headed Demo E2E with video (`dev`, `[CRM-QUEUE-001]`)   | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/ds/crm/specs/shift-queue/ --headed --repeat-each=1` |
| Headless Demo E2E with video (`dev`, `[CRM-QUEUE-001]`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/ds/crm/specs/shift-queue/ --repeat-each=1`          |

### Coverage Summary

- **`shift-queue.positive.web.spec.ts`** (`@ds_crm @mutating @smoke @positive @orders`, Hybrid API+UI, `video: 'on'`):
    - `[CRM-QUEUE-001]` End-to-end recordable demo of the «Черга на зміну» tab: disabled tab on empty queue (`D3`), active tab showing exactly 2/4 shifts (`1/1` & `0/1`, excluding decoys) on `D2`, confirmed badge + disabled «Підтвердити» guard on full shift, real overlap warning icon on `B` (`D3`), confirming `A` on `0/1` (`PATCH` `200`, backend `assigned`), refusing `B` on `09:00–13:00` (`PATCH` `200`, shift leaves queue, backend `refused`), and zero runtime/console/API errors.

---

<a id="withdrawn-apply-requests"></a>

## DS CRM Withdrawn Apply Requests Web UI Tests (`#23571`)

> **Source of Truth:** Redmine [#23571](https://redmine.eco-n-tech.co.uk/issues/23571) (related: [#23149](https://redmine.eco-n-tech.co.uk/issues/23149), [#23335](https://redmine.eco-n-tech.co.uk/issues/23335)). Uses Hybrid API+UI pattern: seeds orders/shifts via API and verifies CRM UI rendering + backend persistence, cleaning up all created orders in `finally`.

### Run Commands

| Scenario / Suite                               | Command                                                                                                                                   |
| :--------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------- |
| All CRM Withdrawn Apply Requests Web UI (dev)  | `npm run run:tests -- web --env=dev --spec=tests/web/ds/crm/specs/withdrawn-apply-requests`                                               |
| Positive suite (`CRM-WITHDRAW-001..002`) (dev) | `npm run run:tests -- web --env=dev --spec=tests/web/ds/crm/specs/withdrawn-apply-requests/withdrawn-apply-requests.positive.web.spec.ts` |

### Coverage Summary

- **`withdrawn-apply-requests.positive.web.spec.ts`** (`@ds_crm @mutating @regression @positive @orders`):
    - `[CRM-WITHDRAW-001]` Full-withdraw card renders «Відгук відкликано» with timestamp; clicking delete triggers `POST /v1/orders/apply-requests/{uuid}/dismiss/` (`200`), removes card from DOM, hides it in API, and keeps shifts `withdrawn`.
    - `[CRM-WITHDRAW-002]` Partial-withdraw card renders «Кандидат змінив відгук» block; clicking «Підтвердити» assigns only remaining `applied` shifts while keeping the withdrawn shift `withdrawn`.

---
