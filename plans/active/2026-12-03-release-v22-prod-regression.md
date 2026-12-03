# Release V22 — `@prod` Regression Plan & PROD Test Registry

> **Source of Truth:** Redmine [#23538](https://redmine.eco-n-tech.co.uk/issues/23538) (Release V22, `fixed_version_id=557`, `MR main !667`)
> **Related Tickets in Scope (Backend `MR main !667`):** [#23536](https://redmine.eco-n-tech.co.uk/issues/23536), [#23514](https://redmine.eco-n-tech.co.uk/issues/23514), [#23513](https://redmine.eco-n-tech.co.uk/issues/23513), [#23465](https://redmine.eco-n-tech.co.uk/issues/23465) _(excluded from `@prod`)_, [#23335](https://redmine.eco-n-tech.co.uk/issues/23335), [#23352](https://redmine.eco-n-tech.co.uk/issues/23352), [#23440](https://redmine.eco-n-tech.co.uk/issues/23440)
> **Related Tickets (FE / Mobile / Excluded):** [#23353](https://redmine.eco-n-tech.co.uk/issues/23353) (FE CRM), [#23550](https://redmine.eco-n-tech.co.uk/issues/23550) (FE CRM deeplink trim), [#23408](https://redmine.eco-n-tech.co.uk/issues/23408) (FE CRM translation), [#23183](https://redmine.eco-n-tech.co.uk/issues/23183) (FE HR modal), [#23492](https://redmine.eco-n-tech.co.uk/issues/23492) (Mobile DS 2h start), [#23516](https://redmine.eco-n-tech.co.uk/issues/23516) (Unitalk Maria-1 — **dev-only, NOT in `MR main !667`**)
> **Plan Mode:** `FULL`
> **Plan Status:** `READY`

## Goals & Non-Goals

### Goals

- Replace the blunt `TEST_ENV=prod` block with **tag-based `@prod` gating**:
    - Add `@prod` to the official tag taxonomy (`scripts/generate-test-registry.mjs`, `.agents/rules/mobile-aqa.md`, `scripts/run-tests.mjs`).
    - When `--env=prod` is passed to `run:tests`, **ONLY tests explicitly tagged `@prod` can execute** (auto-injected into include filter; tests without `@prod` are guaranteed never to run on PROD).
- Enable **company-scoped hard-delete on PROD** so every `@prod @mutating` test leaves **zero garbage**:
    - `HR_PHONE=0770000000` is confirmed as the dedicated QA test company on PROD.
    - `DjangoAdminApi.hardDeleteOrder(orderId, { expectedClientId })` is permitted on `TEST_ENV=prod` **ONLY** after verifying the target order belongs to `hrProfile.company.id` (the dedicated QA test company) — never arbitrary production orders.
    - `scripts/run-tests.mjs` auto-enables `--cleanup` (`CLEANUP_TEST_DATA=1`) on `--env=prod` so every created test order is hard-deleted in `afterEach` / `CleanupRegistry`.
- Tag all eligible existing DS tests with `@prod` AND add the new Release V22 API `@prod @regression` specs (`#23514`, `#23440`, `#23536`, `#23335`, `#23352`), backed by a complete **PROD Test Registry** below.

### Non-Goals (Out of Scope)

- **NO `@prod` tag on Analytics (`#23465` / `tests/api/ds/analytics/` & `tests/e2e/ds/analytics/`):** Product analytics tables (`analytics_*`) have no delete API; running them on PROD permanently pollutes BI metrics. Keep on `dev`/`staging` only.
- **NO `@prod` tag on Contractor Registration (`API-REG-*`, `DS-REG-*`), Aggressive Security Fuzzing (`API-SEC-*`), or Multi-Shift Push/Rating E2E (`E2E-PUSH-*`, `E2E-RATE-*`):** Avoids synthetic user DB churn, WAF/rate-limit noise, and multi-shift state pollution on PROD.
- **NO `#23516` (Unitalk Maria-1) automation:** Dev-only MR, not part of Release V22 `MR main !667`.
- **NO unguarded `DjangoAdminApi` deletes on PROD:** Deleting any order without `expectedClientId === hrProfile.company.id` verification MUST throw and abort.

## Verified Facts (Evidence Ledger)

| Fact / Contract                                                                                                                                                                                                                | Verification Source / Command                                                               | Status     |
| :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------ | :--------- |
| `HR_PHONE=0770000000` in `.env.prod` is a dedicated QA test company; analytics excluded from PROD; all other DS regression tests allowed on PROD with mandatory hard-delete                                                    | User confirmation (2026-12-03)                                                              | `VERIFIED` |
| Release V22 (`fixed_version_id=557`) has 14 tickets; `MR main !667` contains 7 BE tickets (`#23335`, `#23352`, `#23440`, `#23465`, `#23514`, `#23513`, `#23536`)                                                               | Redmine API `#23538` Journal `#125102` + `issues.json?fixed_version_id=557`                 | `VERIFIED` |
| `#23514` `FEED_DEPRIORITIZED_CLIENT_ID = eca648bf-92d0-429c-b430-6564d45b716c` is configured **ONLY on PROD**                                                                                                                  | Redmine `#23514` & `#23538` Journal `#125102`                                               | `VERIFIED` |
| `#23440` backfilled 186 active ДоСправи orders on PROD (65 with HTTPS logo, 121 with display name + fallback placeholder)                                                                                                      | Redmine `#23440` comment (2026-12-02)                                                       | `VERIFIED` |
| `scripts/generate-test-registry.mjs` currently allows only `SAFETY_TAGS = ['@prod_safe', '@mutating']` (does NOT yet allow `@prod`)                                                                                            | `read_file` `scripts/generate-test-registry.mjs` L26-L28                                    | `VERIFIED` |
| `scripts/run-tests.mjs` currently enforces `@prod_safe` and blocks `@mutating` on `prod` unless `--allow-prod-mutations` is passed                                                                                             | `read_file` `scripts/run-tests.mjs` L179-L190                                               | `VERIFIED` |
| `DjangoAdminApi` currently hard-blocks `TEST_ENV=prod` (`L34`, `L58`), causing `OrdersApi.cleanupOrderAsCrm()` to fall back to soft-delete (`deleted`/`archived`); `scripts/cleanup-test-orders.ts` also blocks `prod` (`L29`) | `read_file` `shared/api/common/djangoAdminApi.ts`, `ordersApi.ts`, `cleanup-test-orders.ts` | `VERIFIED` |
| `.env.prod` has `DJANGO_ADMIN_URL/USER/PASSWORD`, `CRM_AGENT_EMAIL/PASSWORD`, `HR_PHONE/OTP`, `DS_CONTRACTOR_1/2_PHONE/OTP`; **missing** `CRM_SALES_EMAIL/PASSWORD`, `NETPEAK_ORDERS_CSV_URL`, `DS_CONTRACTOR_3_PHONE/OTP`     | Masked key scan of `.env.prod`                                                              | `VERIFIED` |
| `POST /v1/orders/external/{id}/change-status/` supports `status: "cancelled"` in OpenAPI; `OrdersApi.changeOrderStatusAsCrm()` TS union omits `'cancelled'`                                                                    | `npm run api:lookup -- change-status` + `ordersApi.ts` L226                                 | `VERIFIED` |
| `POST /v1/orders/contractor/shifts/{id}/withdraw/` & `POST /v1/orders/contractor/shifts/withdraw/` exist in DS OpenAPI                                                                                                         | `npm run api:lookup -- withdraw`                                                            | `VERIFIED` |
| Exact query param name for `#23536` CRM order search (`GET /v1/orders/order/?search=...`) verified live on `staging` (matches title, address, client name)                                                                     | Live staging probe (`GET /v1/orders/order/?search=...`)                                     | `VERIFIED` |

## Architectural Trade-offs

- **Option A (Chosen — `@prod` Tag Gating + Company-Scoped Hard-Delete):**
    - Keep existing `@prod_safe` (read-only) and `@mutating` (creates/modifies data) safety tags intact for clarity, and add orthogonal **`@prod`** eligibility tag in `scripts/generate-test-registry.mjs`.
    - On `--env=prod`, `scripts/run-tests.mjs` automatically enforces `--tag=@prod` (so tests without `@prod` can NEVER run on PROD) and enables `--cleanup` by default.
    - `DjangoAdminApi.hardDeleteOrder(orderId, { expectedClientId })` allows PROD hard-delete ONLY when `order.client.id === expectedClientId` (verified via CRM API against `hrProfile.company.id` of `0770000000`).
    - _Pros:_ Exact match to user workflow ("не запускати якщо немає тегу `@prod`"), zero-garbage PROD cleanup, zero risk of deleting real client orders, preserves `@prod_safe` vs `@mutating` distinction so user can still run read-only only (`--env=prod --tag=@prod,@prod_safe`) or full regression (`--env=prod --tag=@prod,@regression`).
    - _Cons:_ Requires updating `run-tests.mjs`, `generate-test-registry.mjs`, `djangoAdminApi.ts`, and tagging existing eligible specs.
- **Option B (Rejected — Remove All PROD Guards in `DjangoAdminApi`):**
    - _Why rejected:_ Without `expectedClientId` ownership check, a bug or wrong UUID could permanently hard-delete a real client's production order.
- **10x Change-Cost & Negative Constraints:**
    - Single Source of Truth for `@prod` gating lives in `scripts/run-tests.mjs` + `scripts/generate-test-registry.mjs` (adding `@prod` to any new spec automatically includes it in PROD runs and `docs/test-registry.md`).
    - **DO NOT** hardcode repeated BVA/tolerance/search cases inline in `*.spec.ts`; drive them from typed data tables in `shared/helpers/`.

---

## PROD Test Registry (`@prod` Scope — 48 Tests Total)

### 1. New Release V22 API Regression Tests (14 Tests — All `@prod @regression`)

| Test ID               | Feature / Ticket            | Tags                                                                             | Mode & Cleanup             | What It Tests                                                                                                                                                                                     |
| :-------------------- | :-------------------------- | :------------------------------------------------------------------------------- | :------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `API-FEED-001`        | `feed-ranking` (`#23514`)   | `@ds_api @prod @smoke @regression @positive @prod_safe @orders`                  | Read-only (0 writes)       | Verifies open feed (`GET /v2/orders/order/open/`) schema and asserts ALL orders of client ДоСправи (`eca648bf-...`) appear strictly AFTER all other companies on PROD.                            |
| `API-FEED-002`        | `feed-ranking` (`#23440`)   | `@ds_api @prod @regression @positive @prod_safe @orders`                         | Read-only (0 writes)       | Verifies ДоСправи/Jooble orders in PROD open feed return real `order_display_company_name` (not generic `"ДоСправи"`) and valid HTTPS logo or fallback placeholder.                               |
| `API-FEED-003`        | `feed-ranking` (`#23514`)   | `@ds_api @prod @regression @negative @boundary @prod_safe @orders`               | Read-only (0 writes)       | Open feed query BVA (`limit=0/-1`, invalid `ordering`, empty `search`) returns clean `200`/`400` without `500` or server info leaks.                                                              |
| `API-ORDERSEARCH-001` | `order-search` (`#23536`)   | `@ds_crm_api @prod @smoke @regression @positive @prod_safe @orders`              | Read-only (0 writes)       | CRM Agent searches existing orders by title, street/city address, and client company name and finds matching orders.                                                                              |
| `API-ORDERSEARCH-002` | `order-search` (`#23536`)   | `@ds_crm_api @prod @regression @positive @prod_safe @orders`                     | Read-only (0 writes)       | Verifies company search matches real `client.name` (not feed display name `order_display_company_name`) + Sales role check when `CRM_SALES_EMAIL` is set.                                         |
| `API-ORDERSEARCH-003` | `order-search` (`#23536`)   | `@ds_crm_api @prod @regression @negative @boundary @security @prod_safe @orders` | Read-only (0 writes)       | Search BVA (`""`, 256-char string, non-matching UUID) & RBAC (Contractor JWT denied `403`) with zero `500`/leaks.                                                                                 |
| `API-WITHDRAW-001`    | `shift-withdraw` (`#23335`) | `@ds_api @prod @regression @positive @mutating @orders`                          | Hard-delete (`0770000000`) | Contractor applies (`applied`), withdraws via `POST .../shifts/{id}/withdraw/` with `reason_id` → `200 withdrawn`, disappears from `GET /v1/orders/apply-requests/`, can re-apply.                |
| `API-WITHDRAW-002`    | `shift-withdraw` (`#23335`) | `@ds_api @prod @regression @positive @mutating @orders`                          | Hard-delete (`0770000000`) | Batch `POST .../shifts/withdraw/` on 2-shift `apply_request` (1 `applied`, 1 `assigned`) → unconfirmed becomes `withdrawn`, confirmed stays `assigned` in `skipped`.                              |
| `API-WITHDRAW-003`    | `shift-withdraw` (`#23335`) | `@ds_api @prod @regression @negative @boundary @mutating @orders`                | Hard-delete (`0770000000`) | Empty `reason_id` → `400`; withdraw on `assigned` shift → `400`; `transit('reject')` on `applied` → `400`; BOLA (Contractor 2 withdrawing Contractor 1's shift) → `403`/`404`.                    |
| `API-CRMLOGIC-001`    | `crm-logic-v22` (`#23352`)  | `@ds_crm_api @prod @smoke @regression @positive @prod_safe @orders`              | Read-only (0 writes)       | Migration check: `GET /v1/orders/order/?status=cancelled` succeeds (`200`) and legacy `status=deactivated` returns `0` orders on PROD.                                                            |
| `API-CRMLOGIC-002`    | `crm-logic-v22` (`#23352`)  | `@ds_crm_api @prod @regression @positive @mutating @orders`                      | Hard-delete (`0770000000`) | Cancel empty order → `status: cancelled`; cancel order with assigned contractor requires `confirm: true` → `cancelled`; double-cancel doesn't return `500`; visible in archive, absent in active. |
| `API-CRMLOGIC-003`    | `crm-logic-v22` (`#23352`)  | `@ds_api @prod @regression @positive @mutating @orders`                          | Hard-delete (`0770000000`) | 50% adjustment tolerance (`new_time`): 4h shift reported → HR confirms with `05:00:00` (+25%), `06:00:00` (+50%), and without `new_time` → all `200 agreed`.                                      |
| `API-CRMLOGIC-004`    | `crm-logic-v22` (`#23352`)  | `@ds_api @prod @regression @positive @mutating @orders`                          | Hard-delete (`0770000000`) | 2h late-start window: shift moved back 65 min and 115 min via CRM → `transit('start')` succeeds (`working`), not prematurely `miss_work`.                                                         |
| `API-CRMLOGIC-005`    | `crm-logic-v22` (`#23352`)  | `@ds_api @prod @regression @negative @boundary @mutating @orders`                | Hard-delete (`0770000000`) | 50% tolerance violation: 4h shift confirmed with `07:00:00` (+75%) → `400` mentioning `50%` (NOT `20%`); removing an occupied shift succeeds without legacy blocker.                              |

### 2. Existing DS Tests to Tag with `@prod` (34 Tests)

| Test IDs                                    | Layer / Feature                                    | Mode & Cleanup                  | What They Test                                                                                                                                                                                                                                                                                                                                                                                                                        |
| :------------------------------------------ | :------------------------------------------------- | :------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `API-AUTH-001`..`003` (3)                   | DS API (`auth`)                                    | Read-only (`@prod @prod_safe`)  | CRM Agent login contract + invalid credentials (`400`/`401`) + empty/malformed payload BVA.                                                                                                                                                                                                                                                                                                                                           |
| `API-DEEPLINK-001`, `002`, `004`, `008` (4) | DS API (`order-deeplink`, `#23513`)                | Read-only (`@prod @prod_safe`)  | Active order OneLink format, list↔detail 1:1 `deeplink` parity, non-active string type, query BVA.                                                                                                                                                                                                                                                                                                                                    |
| `API-DEEPLINK-003`, `005`, `006`, `007` (4) | DS API (`order-deeplink`, `#23513`)                | Hard-delete (`@prod @mutating`) | Full Netpeak export lifecycle _(requires `NETPEAK_ORDERS_CSV_URL` in `.env.prod`)_, read-only `deeplink` mass-assignment check, auth/RBAC, path `{id}` BVA.                                                                                                                                                                                                                                                                           |
| `API-SHIFT-001`..`013` (13)                 | DS API (`shift-lifecycle`)                         | Hard-delete (`@prod @mutating`) | Full HR→CRM→Contractor→HR shift lifecycle (`001`) + unmoderated/duplicate/FSM (`002`), creation BVA & cross-company IDOR (`003`–`004`), moderation RBAC (`005`), concurrency/overflow/past (`006`–`008`), assign/withdraw/refuse (`009`), transit & `add-time` BVA (`010`–`011`), post-`agreed` immutability & contractor BOLA (`012`–`013`). _(Note: `007`/`013` need `DS_CONTRACTOR_3` or graceful fallback to `DS_CONTRACTOR_2`.)_ |
| `CRM-DEEPLINK-001`, `002`, `005`–`008` (6)  | DS CRM Web (`order-deeplink`, `#23513`/`#23550`)   | Read-only (`@prod @prod_safe`)  | CRM Web deeplink rendering, clipboard copy, responsive viewports, boundary/whitespace/XSS payload safety, unauthenticated redirect.                                                                                                                                                                                                                                                                                                   |
| `CRM-DEEPLINK-003`, `004` (2)               | DS CRM Web (`order-deeplink`, `#23513`)            | Hard-delete (`@prod @mutating`) | Freshly activated unexported order hides deeplink block; switching between exported/unexported orders updates header cleanly.                                                                                                                                                                                                                                                                                                         |
| `DS-SMOKE-001`, `DS-AUTH-001`..`002` (3)    | Mobile DS iOS (`smoke`, `auth`)                    | Read-only (`@prod @prod_safe`)  | Real iPhone TestFlight launch, phone+OTP login & backend profile parity, incomplete 8-digit phone validation.                                                                                                                                                                                                                                                                                                                         |
| `DS-INVUI-001`..`003`, `E2E-SHIFT-001` (4)  | Mobile DS / E2E (`crm-invites`, `shift-lifecycle`) | Hard-delete (`@prod @mutating`) | _(Optional iPhone UI runs)_ CRM invite badges & accept flow + full Mobile+API shift E2E with hard-delete.                                                                                                                                                                                                                                                                                                                             |

### 3. Explicitly EXCLUDED from `@prod` (NO `@prod` Tag — 41 Tests)

| Test IDs                                                        | Feature                          | Why Excluded from `@prod`                                                                           |
| :-------------------------------------------------------------- | :------------------------------- | :-------------------------------------------------------------------------------------------------- |
| `API-ANALYTICS-001`..`019` (18), `E2E-ANALYTICS-001`..`007` (7) | `analytics` (`#23465`, `#23541`) | Writes fake rows into `analytics_*` tables with no delete API — permanently pollutes PROD BI.       |
| `API-REG-001`..`008` (8), `DS-REG-001`..`002` (2)               | `contractors` / `registration`   | Creates/deletes synthetic contractor accounts in PROD user DB.                                      |
| `API-SEC-001`..`006` (6)                                        | `security`                       | Aggressive SQLi/XSS/fuzzing payloads against PROD auth & registration endpoints.                    |
| `E2E-PUSH-001`..`003` (3), `E2E-RATE-001`..`002` (2)            | `milestone-push`, `app-rating`   | Runs 3–5 multi-shift chains + contractor rating state + real push/syslog timing (dev/staging only). |

---

## Tasks & Dependency Graph

### T1: `@prod` Tag Taxonomy, Runner Gating & Company-Scoped PROD Hard-Delete `[parallel]`

- **Files:**
    - Modify: `scripts/generate-test-registry.mjs` (allow `@prod` tag in `ALLOWED_TAGS` / `ENV_TAGS` and include `@prod` count in summary)
    - Modify: `scripts/run-tests.mjs` (on `--env=prod`, auto-require `@prod` tag and auto-enable `--cleanup` + `ALLOW_PROD_HARD_DELETE=1`; block non-`@prod` specs on `prod`)
    - Modify: `shared/api/common/djangoAdminApi.ts` (replace blunt `TEST_ENV=prod` throw with guarded `allowProdHardDelete` requiring verified `expectedClientId` ownership check before `hardDeleteOrder()`)
    - Modify: `shared/api/common/ordersApi.ts` (add `'cancelled'` to `changeOrderStatusAsCrm`, add `search` query support, pass `hrProfile.company.id` as `expectedClientId` to `hardDeleteOrder()`)
    - Modify: `shared/api/common/shiftsApi.ts` (add `withdrawShiftAsContractor`, `withdrawApplyRequestAsContractor`, `listApplyRequestsAsCrm`)
    - Modify: `scripts/cleanup-test-orders.ts` (allow `--env=prod` ONLY with `expectedClientId === hrProfile.company.id` verification)
    - Modify: `.agents/rules/mobile-aqa.md` (document `@prod` tag rule)
- [x] Step 1: Refresh OpenAPI cache (`npm run api:sync -- --refresh`) and confirm `#23536` `search` query param + `#23352` `cancelled` schema.
- [x] Step 2: Implement `@prod` gating in `run-tests.mjs` + `generate-test-registry.mjs` and company-scoped hard-delete in `djangoAdminApi.ts` / `ordersApi.ts` / `cleanup-test-orders.ts` + invariant unit test in `tests/api/infra/`.
- [x] Step 3: Verify via: `npm run verify && npm run test:infra`

### T2: Tag Existing Eligible DS Tests with `@prod` `[depends: T1]`

- **Files:**
    - Modify: `tests/api/ds/auth/crm-auth.positive.api.spec.ts`
    - Modify: `tests/api/ds/auth/crm-auth.negative.api.spec.ts`
    - Modify: `tests/api/ds/order-deeplink/order-deeplink.positive.api.spec.ts`
    - Modify: `tests/api/ds/order-deeplink/order-deeplink.negative.api.spec.ts`
    - Modify: `tests/api/ds/shift-lifecycle/full-shift-flow.positive.api.spec.ts`
    - Modify: `tests/api/ds/shift-lifecycle/shift-lifecycle.negative.api.spec.ts`
    - Modify: `tests/api/ds/shift-lifecycle/order-creation.negative.api.spec.ts`
    - Modify: `tests/api/ds/shift-lifecycle/moderation.negative.api.spec.ts`
    - Modify: `tests/api/ds/shift-lifecycle/apply-concurrency.negative.api.spec.ts`
    - Modify: `tests/api/ds/shift-lifecycle/assignment.negative.api.spec.ts`
    - Modify: `tests/api/ds/shift-lifecycle/shift-transit.negative.api.spec.ts`
    - Modify: `tests/api/ds/shift-lifecycle/confirmation-security.negative.api.spec.ts`
    - Modify: `tests/web/ds/crm/specs/order-deeplink/order-deeplink.positive.web.spec.ts`
    - Modify: `tests/web/ds/crm/specs/order-deeplink/order-deeplink.negative.web.spec.ts`
    - Modify: `tests/mobile/ds/specs/smoke/app-launch.spec.ts`
    - Modify: `tests/mobile/ds/specs/auth/phone-otp-login.positive.spec.ts`
    - Modify: `tests/mobile/ds/specs/auth/phone-otp-login.negative.spec.ts`
- [x] Step 1: Add `@prod` tag to all 34 eligible existing DS tests listed in the PROD Test Registry above (keep `analytics`, `contractors`, `security`, `milestone-push`, `app-rating` WITHOUT `@prod`).
- [x] Step 2: Ensure every `@prod @mutating` spec cleans up via `CleanupRegistry` / `cleanupOrderAsCrm` with zero skipped cleanup when `--cleanup` is active.
- [x] Step 3: Verify via: `npm run registry:sync && npm run verify`

### T3: New V22 `@prod @regression` Read-Only Specs — Feed Ranking (`#23514`, `#23440`) & Order Search (`#23536`) `[depends: T1]`

- **Files:**
    - Create: `tests/api/ds/feed-ranking/feed-ranking.positive.api.spec.ts`
    - Create: `tests/api/ds/feed-ranking/feed-ranking.negative.api.spec.ts`
    - Create: `tests/api/ds/feed-ranking/README.md`
    - Create: `tests/api/ds/order-search/order-search.positive.api.spec.ts`
    - Create: `tests/api/ds/order-search/order-search.negative.api.spec.ts`
    - Create: `tests/api/ds/order-search/README.md`
- **Test IDs:** `[API-FEED-001]`..`[API-FEED-003]`, `[API-ORDERSEARCH-001]`..`[API-ORDERSEARCH-003]`
- [x] Step 1: Implement `feed-ranking` and `order-search` specs with Redmine URLs in `test.describe` and concise `README.md`.
- [ ] Step 2: Verify via: `npm run run:tests -- --env=prod --tag=@prod,@prod_safe --spec=tests/api/ds/feed-ranking` and `--spec=tests/api/ds/order-search`

### T4: New V22 `@prod @regression` Mutating Specs — Shift Withdraw (`#23335`) & CRM Logic (`#23352`) `[depends: T1]`

- **Files:**
    - Create: `tests/api/ds/shift-withdraw/shift-withdraw.positive.api.spec.ts`
    - Create: `tests/api/ds/shift-withdraw/shift-withdraw.negative.api.spec.ts`
    - Create: `tests/api/ds/shift-withdraw/README.md`
    - Create: `tests/api/ds/crm-logic-v22/crm-logic-v22.positive.api.spec.ts`
    - Create: `tests/api/ds/crm-logic-v22/crm-logic-v22.negative.api.spec.ts`
    - Create: `tests/api/ds/crm-logic-v22/README.md`
- **Test IDs:** `[API-WITHDRAW-001]`..`[API-WITHDRAW-003]`, `[API-CRMLOGIC-001]`..`[API-CRMLOGIC-005]`
- [x] Step 1: Implement `shift-withdraw` and `crm-logic-v22` specs with mandatory `CleanupRegistry` hard-delete in `afterEach` and concise `README.md`.
- [ ] Step 2: Verify first on `staging`, then on `prod`: `npm run run:tests -- --env=staging --cleanup --spec=tests/api/ds/shift-withdraw` and `--spec=tests/api/ds/crm-logic-v22`.

### T5: Registry, Wiki Sync & Full PROD Regression Run + Zero-Garbage Audit `[depends: T2, T3, T4]`

- **Files:**
    - Modify: `docs/test-registry.md` (via `npm run registry:sync`)
    - Modify: `docs/test-registry.json` (via `npm run registry:sync`)
    - Modify: `wiki/` (via `npm run wiki:sync`)
- [x] Step 1: Run `npm run registry:sync && npm run wiki:sync && npm run verify && npm run test:infra`.
- [ ] Step 2: Run full PROD API regression: `npm run run:tests -- api --env=prod --tag=@prod,@regression` (auto-enables hard-delete cleanup) and confirm `logs/created-test-orders.json` has `0` remaining PROD orders.
- [ ] Step 3: Run PROD CRM Web `@prod` suite (`order-deeplink`) + manual/iPhone spot-checks for `#23492` (2h start UI), `#23353` («Відмінені»/50% UI), `#23408` (translation), and `#23183` (HR leave modal).

## Review Focus (Top Failure Modes)

1. **Unintended PROD Deletion (`T1`):** `DjangoAdminApi` on `prod` MUST abort if `expectedClientId` is missing or does not match `hrProfile.company.id` (`0770000000`) — covered by infra unit test.
2. **Non-`@prod` Test Leaking onto PROD (`T1`, `T2`):** `scripts/run-tests.mjs` MUST reject/filter out any test without `@prod` on `--env=prod` (especially `analytics`).
3. **Orphaned PROD Orders on Test Failure (`T2`, `T4`):** Every `@prod @mutating` test MUST register `ordersApi.cleanupOrderAsCrm(order.id)` in `CleanupRegistry` inside `finally`/`afterEach`, and `cleanup:orders --env=prod` must be able to sweep any leftovers belonging to `0770000000`.
4. **Missing `.env.prod` Optional Keys (`T2`, `T3`):** `API-DEEPLINK-003` (`NETPEAK_ORDERS_CSV_URL`), `API-ORDERSEARCH-002` (`CRM_SALES_EMAIL`), and `API-SHIFT-007/013` (`DS_CONTRACTOR_3`) must gracefully handle missing optional prod env vars instead of failing ambiguously.
5. **Vacuous Feed Deprioritization Check (`T3`):** `#23514` must paginate/fetch enough open orders (`limit=200`) to assert both non-ДоСправи and ДоСправи items exist and appear in strict order.

## Findings & Discovered Weak Spots

- _(Updated during execution)_
