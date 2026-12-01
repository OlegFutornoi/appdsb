# Order Deeplink in CRM Agent Order Details (`#23513`) — Zero-Trust Plan

> **Source of Truth:** Redmine [#23513](https://redmine.eco-n-tech.co.uk/issues/23513) (`QA`, `High`, `Release V22`, Tag: `CRM`, MR `!662`)
>
> - **Design:** Figma [`node-id=25047-119707`](https://www.figma.com/design/bXhjQrkXHgKolcgb1YJEP7/ДоСправи-Project-UI-Design-file?node-id=25047-119707) + Redmine attachment `#30358` (`Order moderation_changing title.jpg`)
> - **Planning Reference:** `#23446` (403 Forbidden for current Redmine API key; scope grounded directly from `#23513` description, Journals `#124792`–`#125079`, OpenAPI, and live `dev` API/CRM UI)
> - **Plan Mode:** `FULL`
> - **Plan Status:** `READY`
> - **Target Env:** `dev` (`ADMIN_API_URL` = `https://dev.dospravy.com.ua/api`, `CRM_WEB_URL` = `https://crm-dev.dospravy.com.ua`)
> - **Issue Traceability Rule (Mandatory):** Every automated spec file created from this plan MUST include `https://redmine.eco-n-tech.co.uk/issues/23513` directly in its `test.describe(...)` title.

---

## Goals & Non-Goals

### Goals

- Verify Backend implementation of `deeplink` on `GET /v1/orders/order/` and `GET /v1/orders/order/{id}/` (`OrderWithAssigned` serializer): exact AppsFlyer OneLink format, `deep_link_value === order.id`, `deep_link_sub1 === "order"`, `deep_link_sub2 === order.category`, empty string `""` before first Netpeak export, read-only enforcement, and role/auth boundaries.
- Verify Frontend implementation in CRM (`CRM_WEB_URL/activeOrders` → Orders tab): conditional rendering of `.order-deeplink__field` (shown only when `deeplink` is non-empty; hidden when `""`, showing only `Order <form_number>`), read-only truncated `input[aria-label="Deeplink"]` with full `title`/`value`, `Копіювати` button copying the exact full URL to clipboard + showing `Скопійовано!` toast, layout stability across viewports, and XSS/malformed-URL safety.
- Produce real, runnable Playwright API (`tests/api/ds/order-deeplink/`) and Playwright CRM Web (`tests/web/crm/specs/order-deeplink/`) test suites that prove whether `#23513` works or fails on `dev` without mocking core backend contracts (using `page.route` strictly for isolated FE negative/boundary states like XSS payloads, oversized URLs, null/whitespace values, and clipboard API failure).

### Non-Goals (Out of Scope)

- Mobile iOS deferred deeplink navigation (installing/opening `com.towork` via OneLink URL) — removed from `#23513` final scope in Journal `#124792` and requires physical iPhone + AppsFlyer attribution setup.
- Production Netpeak CSV export (`orders.csv?token=<REDACTED>`) — strictly blocked on `prod` (`triggerNetpeakExportAndFindOrder()` throws on `TEST_ENV=prod`; dev-only URL lives exclusively in gitignored `.env.dev`).
- Adding `deeplink` to HR/Business portal (`BUSINESS_WEB_URL`) or `GET /v1/orders/external/{id}/` (`OrderHR`), which are outside `#23513` CRM Agent scope.

---

## Verified Facts (Evidence Ledger)

| Fact / Contract                                                                                                                                                                                                                                                                                                         | Verification Source / Command                                                                         | Status     |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------- | :--------- |
| `OrderWithAssigned.properties.deeplink` exists (`type: string`, `readOnly: true`, desc: _"OneLink deeplink... Set at the first Netpeak export of an active order; empty string until then."_)                                                                                                                           | `npm run api:sync -- --refresh` + `docs/api/.cache/ds-openapi.json`                                   | `VERIFIED` |
| `OrderWithAssigned` is used by `GET /v1/orders/order/` and `GET /v1/orders/order/{id}/`                                                                                                                                                                                                                                 | `docs/api/.cache/ds-openapi.json`                                                                     | `VERIFIED` |
| `GET /v1/orders/order/?status=active&limit=100` on `dev` returns 26 active orders: 22 with populated OneLink `deeplink`, 4 with `deeplink: ""`                                                                                                                                                                          | Live `dev` API probe (`TEST_ENV=dev`)                                                                 | `VERIFIED` |
| Populated `deeplink` format: `https://dospravy.onelink.me/JqYC?deep_link_value=<order_uuid>&deep_link_sub1=order&deep_link_sub2=<category_uuid>`                                                                                                                                                                        | Live `dev` API probe (`d0de0f5f-f25e-446f-8d2a-07136c170af0`, `424f81a0-281f-4593-bb4f-81ee6eeb1ba2`) | `VERIFIED` |
| Unexported / non-active orders (`moderation`, `cancelled`, `archived`, `deleted`, newly active) return `deeplink: ""` (`typeof === "string"`, never `null`/`undefined`)                                                                                                                                                 | Live `dev` API probe (`4c9b1e6e-...`, `5511e330-...`, `a30db0c9-...`)                                 | `VERIFIED` |
| `GET /v1/orders/crm/agent/order/{id}/`, `GET /v1/orders/external/{id}/`, `GET /v1/users/agent/orders/`, and `GET /v1/orders/apply-requests/` do NOT include `deeplink`                                                                                                                                                  | OpenAPI + live `dev` API probe                                                                        | `VERIFIED` |
| Unauthenticated `GET /v1/orders/order/` → `401`; unauthenticated `GET /v1/orders/order/{id}/` → `404`; invalid/missing UUID → `404`                                                                                                                                                                                     | Live `dev` API probe                                                                                  | `VERIFIED` |
| CRM route `/activeOrders` (`Відгуки і пропозиції`) has 2 radio tabs (`label.ant-radio-button-wrapper`): tab 0 = apply-requests, tab 1 = open active orders (`GET /v1/orders/order/?is_open=true&status=active` + `GET /v1/orders/order/{id}/`)                                                                          | Live `dev` Playwright inspection on `https://crm-dev.dospravy.com.ua/activeOrders`                    | `VERIFIED` |
| Live FE DOM when `deeplink` present: `.order-deeplink` → `.text--xs` (`Order <form_number>`), `.order-deeplink__divider`, `.order-deeplink__field` containing SVG link icon, `input.order-deeplink__url[readonly][aria-label="Deeplink"]` (`title`/`value` = full URL), and `button.order-deeplink__copy` (`Копіювати`) | Live `dev` Playwright DOM inspection (`Вишивальниця` / `424f81a0-...`)                                | `VERIFIED` |
| Clicking `button.order-deeplink__copy` copies exact full `deeplink` to clipboard and shows toast `Скопійовано!`                                                                                                                                                                                                         | Live `dev` Playwright click + `navigator.clipboard.readText()`                                        | `VERIFIED` |
| When `deeplink === ""`, `.order-deeplink__divider`, `.order-deeplink__field`, `input[aria-label="Deeplink"]`, and `button.order-deeplink__copy` are absent; only `Order <form_number>` is rendered                                                                                                                      | Live `dev` Playwright inspection (`Інженер-проєктувальник` / `5511e330-...`)                          | `VERIFIED` |
| Existing shared infra files: `shared/api/common/ordersApi.ts`, `shared/api/common/schemas/order.schema.ts`, `shared/api/common/authApi.ts`, `shared/api/httpClient.ts`, `config/env.ts`                                                                                                                                 | `read_file`                                                                                           | `VERIFIED` |
| No Test ID collisions for `API-DEEPLINK-001..008` and `CRM-DEEPLINK-001..008`                                                                                                                                                                                                                                           | `docs/test-registry.json` check                                                                       | `VERIFIED` |

---

## Requirements Checklists (`#23513`)

### 1. Unified Requirements & Discrepancies Checklist

- **REQ-01 (Business Goal):** Agent in CRM section «Відгуки і пропозиції» (`/activeOrders` → Orders tab) receives a mobile app OneLink `deeplink` for an order so it can be copied into external recruiting tools.
- **REQ-02 (Generation Timing — Override in Journal `#125079`):** `deeplink` is generated during the **first Netpeak export of an active order** (NOT immediately at order creation, despite the ticket title). Before first export, `deeplink` is `""` (empty string).
- **REQ-03 (URL Format Parity with Netpeak CSV):** `deeplink` matches the `deeplink` column of Netpeak `orders.csv`: `https://dospravy.onelink.me/JqYC?deep_link_value=<order_uuid>&deep_link_sub1=order&deep_link_sub2=<category_uuid>`.
- **REQ-04 (Conditional UI Visibility — Journal `#125079`):** When `deeplink` is non-empty, CRM renders the deeplink block (`divider + link icon + truncated read-only input + Копіювати button`) next to `Order <form_number>` in the order header. When `deeplink` is empty, ONLY `Order <form_number>` is shown (no divider, no empty box, no copy button).
- **REQ-05 (Copy to Clipboard UX):** Clicking `Копіювати` copies the full untruncated URL to the clipboard and displays confirmation feedback (`Скопійовано!`).
- **Known Spec/Implementation Gaps to Highlight to PM/Dev:**
    1. _Title vs Behavior:_ Ticket title says «при його створенні», while Journal `#125079` implements lazy generation on first Netpeak export. Confirm if Agent needs deeplink immediately after activating an order before Netpeak sync runs.
    2. _OpenAPI Schema Mismatch:_ `OrderWithAssigned.properties.deeplink` declares `minLength: 1` while returning `""` for unexported orders.
    3. _Apply-Requests Tab (`Відгуки` tab 0):_ `GET /v1/orders/apply-requests/` does not include `deeplink` in nested `order` — only tab 1 (`GET /v1/orders/order/`) exposes it.

### 2. Backend Checklist (`BE`)

- [x] **BE-01:** `GET /v1/orders/order/` returns `deeplink` (string) on every item in `OrderWithAssigned`. (`API-DEEPLINK-001` PASS on `dev`)
- [x] **BE-02:** `GET /v1/orders/order/{id}/` returns `deeplink` (string) matching the list response 1:1. (`API-DEEPLINK-002` PASS on `dev`)
- [x] **BE-03:** For exported `active` orders, `deeplink` is a valid HTTPS `dospravy.onelink.me` URL with `deep_link_value === order.id`, `deep_link_sub1 === "order"`, and `deep_link_sub2` matching `order.category` or `order.categories[].id`. (`API-DEEPLINK-001` PASS on `dev`)
- [x] **BE-04:** For unexported orders (newly created via `POST /v1/orders/external/`, `moderation`, `cancelled`, `archived`, `deleted`, or newly activated before Netpeak export), `deeplink` is strictly `""` (never `null`, never `undefined`, never partial URL). (`API-DEEPLINK-003`, `API-DEEPLINK-004` PASS on `dev`)
- [x] **BE-05:** `deeplink` is `readOnly` — client attempts to inject/overwrite `deeplink` on `POST /v1/orders/external/` or `PATCH /v1/orders/external/{id}/` (including `javascript:alert(1)`, `https://evil.com`, oversized string) are ignored or rejected (`400`), never persisted. (`API-DEEPLINK-005` PASS on `dev`)
- [x] **BE-06:** Auth & RBAC/BOLA — unauthenticated list (`401`), invalid Bearer token (`401`), and non-active order detail (`404` unauth / `403`/`404` contractor) enforce boundaries; malformed/non-existent UUIDs and SQLi/path-traversal payloads in `{id}` return `400`/`404` without `500` or stack trace leaks. (`API-DEEPLINK-006`, `API-DEEPLINK-007` PASS on `dev`)
- [x] **BE-07:** Query filter boundary handling (`status=`, `limit=0`, `limit=-1`, `limit=10000`, `offset=-1`, `is_open=invalid`) returns clean `200`/`400` without `500` and preserves `deeplink` string type on all returned items. (`API-DEEPLINK-008` PASS on `dev`)

### 3. Frontend Checklist (`FE`)

- [x] **FE-01:** On `/activeOrders` → Orders tab (`label.ant-radio-button-wrapper` index 1), selecting an active order WITH `deeplink` displays `.order-deeplink` with `Order <form_number>`, `.order-deeplink__divider`, `.order-deeplink__field`, link SVG icon, `input.order-deeplink__url[readonly][aria-label="Deeplink"]`, and `button.order-deeplink__copy` (`Копіювати`). (`CRM-DEEPLINK-001` PASS on `dev`)
- [x] **FE-02:** The `input.order-deeplink__url` holds the exact full API `deeplink` in both `value` and `title` attributes, is strictly `readonly` (cannot be typed into or cleared), and visually truncates long URLs cleanly without overflowing the blue header or pushing the applicant counter pill off-screen. (`CRM-DEEPLINK-001`, `CRM-DEEPLINK-005` PASS on `dev`)
- [x] **FE-03:** Clicking `button.order-deeplink__copy` copies the exact full untruncated URL to the system clipboard and displays the `Скопійовано!` toast notification. (`CRM-DEEPLINK-002` PASS on `dev`)
- [x] **FE-04:** Selecting an order WITHOUT `deeplink` (`deeplink: ""`) renders ONLY `Order <form_number>` in the header — `.order-deeplink__divider`, `.order-deeplink__field`, `input[aria-label="Deeplink"]`, and `button.order-deeplink__copy` are completely hidden. (`CRM-DEEPLINK-003` PASS on `dev`)
- [x] **FE-05:** Switching dynamically between an order WITH `deeplink` and an order WITHOUT `deeplink` (and back, or between two different orders WITH `deeplink`) updates the header state immediately with zero stale URL carry-over. (`CRM-DEEPLINK-004` PASS on `dev`)
- [x] **FE-06:** Responsive layout at `1440px`, `1280px`, and `1024px` viewports: no horizontal page overflow, no overlapping text/buttons, zero console errors / page errors / failed `/v1/orders/` API calls. (`CRM-DEEPLINK-005` PASS on `dev`)
- [x] **FE-07 (Negative & Boundary):** `""`, `null`, or missing `deeplink` field in API response hides the block cleanly; oversized URL (`2048+` chars) and 1-char URL truncate cleanly without breaking layout and copy in full; XSS payload renders safely without script execution; `navigator.clipboard.writeText` rejection fails gracefully without unhandled `pageerror`; unauthenticated access to `/activeOrders` redirects to `/login`. (`CRM-DEEPLINK-006`, `CRM-DEEPLINK-007`, `CRM-DEEPLINK-008` PASS on `dev`)

---

## Architectural Trade-offs

- **Option A (Chosen):** Extend `shared/api/common/schemas/order.schema.ts` with a typed `crmOrderDetailSchema` (`deeplink: z.string()`) and `shared/api/common/ordersApi.ts` with `listCrmOrders()` / `getCrmOrderDetail()` / `probeCrmOrderRaw()`, plus a dedicated `ActiveOrdersPage` Page Object (`tests/web/crm/pages/ActiveOrdersPage.ts`) and a data-driven negative/boundary matrix (`shared/helpers/deeplinkBoundaryCases.ts`). Drive both BE API (`tests/api/ds/order-deeplink/`) and FE CRM Web (`tests/web/crm/specs/order-deeplink/`) specs from these typed modules.
    - _Pros:_ Zero duplication with `OrdersApi`, strict Zod validation, `O(1)` change cost for new negative/boundary cases, clean separation of `@prod_safe` vs `@mutating`.
    - _Cons:_ Requires adding 1 small helper file (`deeplinkBoundaryCases.ts`) and 1 Page Object (`ActiveOrdersPage.ts`).
- **Option B (Rejected):** Inline `fetch` / `HttpClient` calls and raw `.order-deeplink__copy` selectors directly inside `*.spec.ts` files.
    - _Why rejected:_ Violates APPDS POM & zero-raw-selector rules (`scripts/audit-tests.mjs`), hardcodes test cases inline, and breaks maintainability when CRM selectors or OneLink params evolve.
- **10x Change-Cost & Negative Constraints:** Adding a new boundary/security input requires adding 1 row to `shared/helpers/deeplinkBoundaryCases.ts`; **DO NOT** hardcode repeated BVA payloads inline in `*.spec.ts`, **DO NOT** hardcode URLs/credentials, and **DO NOT** use `page.waitForTimeout()`.

---

## Test Coverage Plan (BE API + FE CRM Web)

### Backend API Coverage (`tests/api/ds/order-deeplink/`)

| Test ID            | Spec File                             | Tags                                                                       | Type                                   | Scenario & Real Verification                                                                                                                                                                                                                                                                  |
| :----------------- | :------------------------------------ | :------------------------------------------------------------------------- | :------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `API-DEEPLINK-001` | `order-deeplink.positive.api.spec.ts` | `@ds_crm_api @smoke @regression @prod_safe @positive @orders`              | Positive                               | `GET /v1/orders/order/?status=active` returns valid `OrderWithAssigned` items where every populated `deeplink` matches `https://dospravy.onelink.me/JqYC` with `deep_link_value === id`, `deep_link_sub1 === "order"`, `deep_link_sub2 === category`                                          |
| `API-DEEPLINK-002` | `order-deeplink.positive.api.spec.ts` | `@ds_crm_api @smoke @regression @prod_safe @positive @orders`              | Positive                               | `GET /v1/orders/order/{id}/` returns exact 1:1 `deeplink` parity with list endpoint for both a populated active order and an unexported (`deeplink: ""`) order                                                                                                                                |
| `API-DEEPLINK-003` | `order-deeplink.positive.api.spec.ts` | `@ds_crm_api @regression @mutating @positive @orders`                      | Positive (Lifecycle)                   | Freshly created order (`POST /v1/orders/external/`) and newly activated order (`change-status` → `active`, before Netpeak export) returns `deeplink: ""` (strictly string, not `null`/`undefined`) on `GET /v1/orders/order/{id}/`; cleaned up via `CleanupRegistry`                          |
| `API-DEEPLINK-004` | `order-deeplink.positive.api.spec.ts` | `@ds_crm_api @regression @prod_safe @positive @orders`                     | Positive (Scope)                       | Non-active orders (`moderation`, `cancelled`, `archived`, `deleted`) never return `null`/`undefined` for `deeplink` (always `typeof === "string"`)                                                                                                                                            |
| `API-DEEPLINK-005` | `order-deeplink.negative.api.spec.ts` | `@ds_crm_api @regression @mutating @negative @security @orders`            | Negative (Mass Assignment / Read-Only) | Client-supplied `deeplink` in `POST /v1/orders/external/` and `PATCH /v1/orders/external/{id}/` (XSS `javascript:alert(1)`, evil URL `https://evil.test`, 2048-char string) is ignored or rejected (`400`), NEVER persisted on `GET /v1/orders/order/{id}/`; cleaned up via `CleanupRegistry` |
| `API-DEEPLINK-006` | `order-deeplink.negative.api.spec.ts` | `@ds_crm_api @regression @prod_safe @negative @security @auth @orders`     | Negative (Auth & RBAC)                 | Unauthenticated `GET /v1/orders/order/` (`401`) and `GET /v1/orders/order/{id}/` (`401`/`404`), invalid Bearer token (`401`), and Contractor JWT (`403`/`404`) cannot read order `deeplink`                                                                                                   |
| `API-DEEPLINK-007` | `order-deeplink.negative.api.spec.ts` | `@ds_crm_api @regression @prod_safe @negative @boundary @security @orders` | Negative (BVA — Path `{id}`)           | Invalid UUID (`not-a-uuid`), empty/numeric ID (`0`, `-1`), non-existent valid UUID (`00000000-0000-4000-8000-000000000000`), max-length 256-char string, and SQLi/path-traversal payloads return `400`/`404` with zero `500` and `assertNoServerInfoLeak()`                                   |
| `API-DEEPLINK-008` | `order-deeplink.negative.api.spec.ts` | `@ds_crm_api @regression @prod_safe @negative @boundary @orders`           | Negative (BVA — Query Params)          | Boundary pagination & filter inputs on `GET /v1/orders/order/` (`limit=0`, `limit=-1`, `limit=10000`, `offset=-1`, `status=nonexistent`, `is_open=invalid`) return clean `200`/`400` without `500` or server info leak                                                                        |

### Frontend CRM Web Coverage (`tests/web/crm/specs/order-deeplink/`)

| Test ID            | Spec File                             | Tags                                                               | Type                                            | Scenario & Real Verification                                                                                                                                                                                                                                                                            |
| :----------------- | :------------------------------------ | :----------------------------------------------------------------- | :---------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `CRM-DEEPLINK-001` | `order-deeplink.positive.web.spec.ts` | `@ds_crm @smoke @regression @prod_safe @positive @orders`          | Positive                                        | Agent opens `/activeOrders` → Orders tab, selects an active order WITH `deeplink` (resolved live from API), verifies `.order-deeplink__field`, `input[aria-label="Deeplink"]` (`readonly`, exact `value` & `title` === API `deeplink`), and `Копіювати` button with zero runtime/console/network errors |
| `CRM-DEEPLINK-002` | `order-deeplink.positive.web.spec.ts` | `@ds_crm @smoke @regression @prod_safe @positive @orders`          | Positive (Clipboard)                            | Clicking `Копіювати` copies the exact full untruncated `deeplink` URL to clipboard (`navigator.clipboard.readText() === apiOrder.deeplink`) and displays `Скопійовано!` toast                                                                                                                           |
| `CRM-DEEPLINK-003` | `order-deeplink.positive.web.spec.ts` | `@ds_crm @smoke @regression @prod_safe @positive @orders`          | Positive (Empty State)                          | Selecting an active order WITHOUT `deeplink` (`deeplink: ""`) renders `Order <form_number>` and hides `.order-deeplink__divider`, `.order-deeplink__field`, `input[aria-label="Deeplink"]`, and `button.order-deeplink__copy`                                                                           |
| `CRM-DEEPLINK-004` | `order-deeplink.positive.web.spec.ts` | `@ds_crm @regression @prod_safe @positive @orders`                 | Positive (State Switching)                      | Switching from order WITH `deeplink` → order WITHOUT `deeplink` → another order WITH `deeplink` updates the header immediately with zero stale URL carry-over                                                                                                                                           |
| `CRM-DEEPLINK-005` | `order-deeplink.positive.web.spec.ts` | `@ds_crm @regression @prod_safe @positive @orders`                 | Positive (Responsive)                           | Deeplink block remains visible, non-overlapping, and free of horizontal page overflow across `1440px`, `1280px`, and `1024px` viewports; read-only input rejects keyboard typing                                                                                                                        |
| `CRM-DEEPLINK-006` | `order-deeplink.negative.web.spec.ts` | `@ds_crm @regression @prod_safe @negative @boundary @orders`       | Negative (BVA — Empty/Null/Whitespace/Long URL) | Intercepting `GET /v1/orders/order/{id}/` with boundary values (`""`, `null`, missing key, `"   "`, 1-char `"a"`, and 2048-char OneLink URL): empty/null/missing hide the block cleanly without runtime errors; 2048-char URL truncates without breaking layout and copies in full                      |
| `CRM-DEEPLINK-007` | `order-deeplink.negative.web.spec.ts` | `@ds_crm @regression @prod_safe @negative @security @orders`       | Negative (XSS & Clipboard Failure)              | Intercepting `deeplink` with XSS payload (`"><img src=x onerror=window.__xss=1>`) does NOT execute script (`window.__xss === undefined`) and renders safely inside read-only `<input>`; simulating `navigator.clipboard.writeText` rejection triggers no unhandled `pageerror`                          |
| `CRM-DEEPLINK-008` | `order-deeplink.negative.web.spec.ts` | `@ds_crm @regression @prod_safe @negative @security @auth @orders` | Negative (Unauth Access)                        | Unauthenticated visitor navigating directly to `/activeOrders` is redirected to `/login` and receives zero order/deeplink data                                                                                                                                                                          |

---

## Tasks & Dependency Graph

### T1: Extend Order Schemas, `OrdersApi`, and Boundary Catalog `[parallel]`

- **Files:**
    - Modify: `shared/api/common/schemas/order.schema.ts`
    - Modify: `shared/api/common/ordersApi.ts`
    - Create: `shared/helpers/deeplinkBoundaryCases.ts`
- **Deliverable:** `crmOrderDetailSchema` (with `deeplink: z.string()`, `form_number`, `category`, `categories`), `OrdersApi.listCrmOrders()`, `OrdersApi.getCrmOrderDetail()`, `OrdersApi.patchExternalOrderRaw()`, `OrdersApi.probeCrmOrderRaw()`, and typed boundary/security matrix (`DEEPLINK_PATH_BVA_CASES`, `DEEPLINK_QUERY_BVA_CASES`, `DEEPLINK_MASS_ASSIGNMENT_PAYLOADS`, `DEEPLINK_FE_BOUNDARY_CASES`).
- [x] Step 1: Add `crmOrderDetailSchema`, `crmOrdersListResponseSchema`, `extractOrderCategoryIds`, and `assertValidOrderDeeplinkUrl` helper.
- [x] Step 2: Add `listCrmOrders`, `getCrmOrderDetail`, `patchExternalOrderRaw`, and `probeCrmOrderRaw` methods to `OrdersApi` + `requireDsCrmWebEnv()` in `config/env.ts`.
- [x] Step 3: Create `shared/helpers/deeplinkBoundaryCases.ts` with typed BVA & OWASP payloads.
- [x] Step 4: Verify via: `npm run typecheck && npm run lint`

### T2: Backend API Positive & Negative/BVA Specs `[depends: T1]`

- **Files:**
    - Create: `tests/api/ds/order-deeplink/order-deeplink.positive.api.spec.ts`
    - Create: `tests/api/ds/order-deeplink/order-deeplink.negative.api.spec.ts`
    - Create: `tests/api/ds/order-deeplink/README.md`
- **Test IDs & Tags:** `[API-DEEPLINK-001]`..`[API-DEEPLINK-008]` (`@ds_crm_api`, `@smoke`/`@regression`, `@prod_safe`/`@mutating`, `@positive`/`@negative`/`@boundary`/`@security`, `@orders`)
- [x] Step 1: Implement positive spec (`API-DEEPLINK-001`..`004`) with Redmine URL `https://redmine.eco-n-tech.co.uk/issues/23513` in `test.describe` and `CleanupRegistry` for mutating lifecycle case (`API-DEEPLINK-003`).
- [x] Step 2: Implement negative/BVA/security spec (`API-DEEPLINK-005`..`008`) driven by `deeplinkBoundaryCases.ts`.
- [x] Step 3: Add `tests/api/ds/order-deeplink/README.md` (Run Commands table first, then coverage summary).
- [x] Step 4: Verify on `dev` via: `npm run run:compact -- env TEST_ENV=dev npx playwright test tests/api/ds/order-deeplink/` (8/8 PASSED)

### T3: CRM Web Page Object & FE Positive/Negative Specs `[depends: T1]`

- **Files:**
    - Create: `tests/web/crm/pages/ActiveOrdersPage.ts`
    - Create: `tests/web/crm/specs/order-deeplink/order-deeplink.positive.web.spec.ts`
    - Create: `tests/web/crm/specs/order-deeplink/order-deeplink.negative.web.spec.ts`
    - Create: `tests/web/crm/specs/order-deeplink/README.md`
- **Test IDs & Tags:** `[CRM-DEEPLINK-001]`..`[CRM-DEEPLINK-008]` (`@ds_crm`, `@smoke`/`@regression`, `@prod_safe`, `@positive`/`@negative`/`@boundary`/`@security`, `@orders`)
- [x] Step 1: Implement `ActiveOrdersPage` with runtime guard (`pageerror`, `console.error`, `/v1/orders/` >= 400), `loginAs()`, `gotoActiveOrdersTab()`, `selectOrderByName()`, `assertDeeplinkVisible(expectedUrl)`, `assertDeeplinkHidden(expectedFormNumber)`, and `copyDeeplinkAndVerifyClipboard(expectedUrl)`.
- [x] Step 2: Implement `order-deeplink.positive.web.spec.ts` (`CRM-DEEPLINK-001`..`005`) using live `dev` orders discovered via `OrdersApi.listCrmOrders({ status: 'active', is_open: true })` (no hardcoded order UUIDs).
- [x] Step 3: Implement `order-deeplink.negative.web.spec.ts` (`CRM-DEEPLINK-006`..`008`) covering BVA payloads, XSS, clipboard failure, and unauthenticated redirect.
- [x] Step 4: Add `tests/web/crm/specs/order-deeplink/README.md`.
- [x] Step 5: Verify on `dev` via: `npm run run:compact -- env TEST_ENV=dev npx playwright test tests/web/crm/specs/order-deeplink/` (8/8 PASSED)

### T4: Registry, Wiki & Full Static Verification `[depends: T2, T3]`

- **Files:**
    - Modify: `docs/test-registry.md` (via `npm run registry:sync`)
    - Modify: `docs/test-registry.json` (via `npm run registry:sync`)
- [x] Step 1: Run `npm run registry:sync && npm run wiki:sync && npm run repo:map` (112 total tests indexed)
- [x] Step 2: Run full deterministic quality gate: `npm run verify && npm run test:infra`

---

## Review Focus (Top 5 Failure Modes)

1. **Truncated URL copied instead of full URL:** UI visually clips `https://dospravy.onelin...`; `CRM-DEEPLINK-002` must assert `navigator.clipboard.readText() === apiOrder.deeplink` (full query params `deep_link_value`, `deep_link_sub1`, `deep_link_sub2`), never substring match.
2. **Stale deeplink persisting across order switches:** Switching from an exported active order to an unexported order (`deeplink: ""`) could leave the previous URL visible; `CRM-DEEPLINK-004` explicitly tests A (with) → B (empty) → C (with different URL).
3. **Mass assignment / client overwrite of `deeplink`:** A malicious or buggy client sending `deeplink: "https://evil.com"` on `POST`/`PATCH /v1/orders/external/` must never persist into `OrderWithAssigned.deeplink`; pinned by `API-DEEPLINK-005`.
4. **Hardcoded order UUIDs breaking across environments (`dev`/`staging`):** Live orders rotate or get archived; both API and Web positive specs must dynamically discover an active exported order and an unexported order via `GET /v1/orders/order/?is_open=true&status=active` instead of hardcoding UUIDs.
5. **Leaked test orders from mutating tests (`API-DEEPLINK-003`, `API-DEEPLINK-005`):** Every test that creates an order via `POST /v1/orders/external/` MUST register cleanup in `CleanupRegistry` and run `cleanup.runAll()` in `finally` / `afterEach`, and carry `@mutating` so `prod` runs auto-block it.

---

## Findings & Discovered Weak Spots

- **Real FE BVA defect caught by `qa-reviewer` + `CRM-DEEPLINK-006`:** When API returns whitespace-only `deeplink: "   "`, CRM FE renders the `.order-deeplink__field` box + `Копіювати` button with a blank input (`Boolean(order.deeplink)` instead of `Boolean(order.deeplink?.trim())`).
- **Live `dev` OpenAPI bug:** `OrderWithAssigned.properties.deeplink` has `"minLength": 1` in Swagger, contradicting both its own description (_"empty string until then"_) and live `dev` responses (`deeplink: ""`). Report to BE dev.
- **Requirement vs Implementation nuance (Journal `#125079`):** Title says _"Генерувати діплінк на ордер при його створенні"_, but BE generates `deeplink` lazily on first Netpeak export of an active order. Confirmed live on `dev` (4 of 26 active orders have `deeplink: ""`, 22 have OneLink URLs).
- **Tab 0 (`Відгуки` / `apply-requests`) gap:** `GET /v1/orders/apply-requests/` does not return `deeplink` in the nested `order` object; only Tab 1 (`Замовлення` / `GET /v1/orders/order/`) exposes it.
- **Secret hygiene:** Redmine `#23513` description contains a production Netpeak CSV URL with `?token=...` — masked everywhere in this plan and excluded from all test code.
