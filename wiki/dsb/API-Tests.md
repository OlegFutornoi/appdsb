# API Tests — До Справи Бізнес (DSB)

> Auto-generated from `tests/api/dsb/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Headless API-тести для DSB (зміни магазинів, Partner ECC, дашборд, білінг та рахунки).

## Зміст

- [`app-update-push`](#app-update-push)
- [`app-version`](#app-version)
- [`billing`](#billing)
- [`crm-invites`](#crm-invites)
- [`dashboard`](#dashboard)
- [`demo-tenant`](#demo-tenant)
- [`onboarding`](#onboarding)
- [`order-card`](#order-card)
- [`promo-campaigns`](#promo-campaigns)
- [`shift-control`](#shift-control)
- [`shift-lifecycle`](#shift-lifecycle)

---

<a id="app-update-push"></a>

## DSB App Update Push — Device `app_version` API & Django Admin Tests (`#23382`)

> **Source of Truth:** Redmine [#23382](https://redmine.eco-n-tech.co.uk/issues/23382) + companion [#23667](https://redmine.eco-n-tech.co.uk/issues/23667)

### Run Commands

| Scenario / Suite                       | CLI Command                                                                                                    |
| :------------------------------------- | :------------------------------------------------------------------------------------------------------------- |
| Full API suite (`dev`)                 | `npm run run:tests -- api --env=dev --spec=tests/api/dsb/app-update-push`                                      |
| Positive API + Django Admin (`dev`)    | `npm run run:tests -- api --env=dev --spec=tests/api/dsb/app-update-push/app-update-push.positive.api.spec.ts` |
| Negative, BVA & OWASP Security (`dev`) | `npm run run:tests -- api --env=dev --spec=tests/api/dsb/app-update-push/app-update-push.negative.api.spec.ts` |
| Full API suite (`staging`)             | `npm run run:tests -- api --env=staging --spec=tests/api/dsb/app-update-push`                                  |

### Coverage Summary

- **`app-update-push.positive.api.spec.ts`** (`@dsb_api`, `@mutating`, `@smoke`/`@regression`, `@positive`):
    - `[DSB-PUSH-001]` Registers new `ios` and `android` devices with `app_version` (`201`), validates Zod schema (`deviceUidSchema`), and confirms persistence in `GET` list & detail.
    - `[DSB-PUSH-002]` Re-registers existing `device_id` with a new `app_version` and different `device_type` (`200`), verifying only `app_version` updates while `id` and `device_type` remain unchanged, plus idempotent re-send.
    - `[DSB-PUSH-003]` Upgrades legacy device created without `app_version` (`null`) and validates max-length `255`-char boundary persistence via `GET`.
    - `[DSB-PUSH-004]` Verifies `column-app_version` and stored value in DSB Django Admin `/notification/device/`.
- **`app-update-push.negative.api.spec.ts`** (`@dsb_api`, `@mutating`, `@regression`, `@negative`/`@boundary`/`@security`):
    - `[DSB-PUSH-005]` Legacy backward-compatibility: re-registering existing `device_id` without `app_version`, or with `""`, `null`, `"   "` returns `400` (`Device already exists.`) without mutating stored `app_version`.
    - `[DSB-PUSH-006]` BVA & method validation: `256`-char `app_version`, missing/empty/null `device_id`, object type-confusion, invalid `device_type` (`400`), `PATCH`/collection `DELETE` (`405`), nil UUID (`404`), and post-probe persistence check.
    - `[DSB-PUSH-007]` OWASP AuthN (`401` on missing/malformed JWT), BOPLA mass-assignment (`user` ignored), and fuzzing (`SQLi`, `XSS`, `2048`-char, `\u0000` → `400`/`422`, zero server info leak).
    - `[DSB-PUSH-008]` OWASP BOLA/IDOR: Actor B receives `404` on `GET`/`DELETE` and `400` on `POST` overwrite of Actor A's device while Actor A's record stays intact.

---

<a id="app-version"></a>

## DSB Notification Device `app_version` API Smoke Tests (`#23667`)

> **Source of Truth:** Redmine [#23667](https://redmine.eco-n-tech.co.uk/issues/23667)

### Run Commands

| Scenario / Suite                      | Command                                                                   |
| :------------------------------------ | :------------------------------------------------------------------------ |
| `app_version` smoke (`staging`)       | `npm run run:tests -- api --env=staging --spec=tests/api/dsb/app-version` |
| `app_version` smoke (`prod`, `@prod`) | `npm run run:tests -- api --env=prod --spec=tests/api/dsb/app-version`    |

### Coverage Summary

- **`app-version.positive.api.spec.ts`**:
    - `[DSB-APPVER-001]` (`@prod`, `@mutating`, `@smoke`) Registers a synthetic `device_id` via `POST /v1/notifications/uids/` with `app_version: "2.5.0"`, updates the same `device_id` to `app_version: "2.6.0"` (confirming same record ID is updated), and checks that deleting the synthetic device record in `afterEach` returns HTTP 2xx.

---

<a id="billing"></a>

## DSB Billing & Invoices API Tests (`#23169`)

### Run Commands

| Scenario                            | Command                                                                                              |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Positive + PDF & Math (dev)         | `npm run run:tests -- api --env=dev --spec="tests/api/dsb/billing/billing.positive.api.spec.ts"`     |
| Positive + PDF & Math (staging)     | `npm run run:tests -- api --env=staging --spec="tests/api/dsb/billing/billing.positive.api.spec.ts"` |
| Negative, RBAC & Boundary (dev)     | `npm run run:tests -- api --env=dev --spec="tests/api/dsb/billing/billing.negative.api.spec.ts"`     |
| Negative, RBAC & Boundary (staging) | `npm run run:tests -- api --env=staging --spec="tests/api/dsb/billing/billing.negative.api.spec.ts"` |
| All DSB Billing API tests           | `npm run run:tests -- api --env=staging --spec=tests/api/dsb/billing`                                |

### Coverage

- **`billing.positive.api.spec.ts`**:
    - `[DSB-BILLING-001]` Validates `GET /v1/tenants/billing/` Zod contract, flat-tier calculation, `next_tier_at`, and tenant `requisites`.
    - `[DSB-BILLING-002]` Validates `GET /v1/tenants/billing/snapshots/` and `.../snapshots/<id>/` contracts, VAT 20%, NBU rate conversion, HTTPS PDF URLs, and contractor breakdown.
    - `[DSB-BILLING-003]` Downloads `rakhunok-YYYY-MM.pdf`, verifies `200 application/pdf`, VAT 20%, totals, customer requisites, and formatting hygiene.
    - `[DSB-BILLING-004]` Downloads `zvit-YYYY-MM.pdf`, verifies NBU date/rate, tier table, active contractors table, and absence of removed Figma detail link.
- **`billing.negative.api.spec.ts`**:
    - `[DSB-BILLING-005]` Verifies `401` on all 5 billing endpoints without auth.
    - `[DSB-BILLING-006]` Verifies BFLA `403` for CRM Agent, HR, and Contractor roles across all 5 endpoints.
    - `[DSB-BILLING-007]` Verifies `404` on non-existent UUIDs, `[400, 404]` on malformed/SQLi IDs, and negative pagination bounds without `5xx` leaks.

---

<a id="crm-invites"></a>

## DSB CRM Invites API Tests (`tests/api/dsb/crm-invites/`)

> Source of Truth: [Redmine #23537](https://redmine.eco-n-tech.co.uk/issues/23537)

### Run Commands

| Scenario / Suite                                | CLI Command                                                                                                       |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| All DSB CRM Invites API tests (dev)             | `npm run run:tests -- api --env=dev --spec="tests/api/dsb/crm-invites/*.api.spec.ts"`                             |
| Positive CRM Invites API suite (dev)            | `npm run run:tests -- api --env=dev --spec="tests/api/dsb/crm-invites/crm-invites.positive.api.spec.ts"`          |
| Negative & Security CRM Invites API suite (dev) | `npm run run:tests -- api --env=dev --spec="tests/api/dsb/crm-invites/crm-invites.negative.api.spec.ts"`          |
| Direct Playwright run (dev)                     | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/crm-invites` |
| Smoke test only (`[DSB-INVITE-001]`)            | `npm run run:tests -- api --env=dev --tag=@dsb_api,@smoke,@orders`                                                |

### Coverage Summary

- **`crm-invites.positive.api.spec.ts`** (`@dsb_api @regression @mutating @positive @orders`):
    - **`[DSB-INVITE-001]`** (`@smoke`) — 1-shift future order CRM invite (`POST /v1/orders/order/{id}/invites/`) -> verified across CRM list, mobile invites list, mobile invited orders, invite detail, and shifts list -> contractor confirms -> `status` transitions `invited` -> `confirmed` with matching `confirmed_shifts`.
    - **`[DSB-INVITE-002]`** — 2-shift future order CRM invite -> detail & `/shifts/` return both shifts -> contractor confirms 1 selected shift -> `confirmed_shifts` contains only the selected shift ID.
    - **`[DSB-INVITE-003]`** — CRM invite rejection with `reject_reason` -> `status` transitions `invited` -> `rejected`, disappears from active mobile inbox (`GET /v1/mobile/invites/`), and persists in `GET /v1/mobile/invites/{id}/` and CRM invite lists.
    - **`[DSB-INVITE-004]`** — Duplicate CRM invite returns `409 Conflict`; re-confirming or re-rejecting an already confirmed invite returns `409 Conflict` with unchanged state.
- **`crm-invites.negative.api.spec.ts`** (`@dsb_api @regression @mutating @negative @orders`):
    - **`[DSB-INVITE-005]`** (`@security`) — Unauthenticated `401` across all 7 invite endpoints, RBAC (`[401, 403]` when contractor calls CRM invite routes), BOLA/IDOR (`[403, 404]` when contractor 2 reads/patches contractor 1's invite), zero info leak, and unchanged invite state.
    - **`[DSB-INVITE-006]`** (`@boundary`) — Invalid UUIDs (`[400, 404]`), missing `contractor_id`, invalid `action` enum, empty `shift_ids: []`, and non-existent `shift_ids` (`[400, 422]`) with zero info leak and unchanged invite state.
    - **`[DSB-INVITE-007]`** (`@security`) — `SECURITY_FUZZ_PAYLOADS` in `contractor_id` and `reject_reason` never cause 5xx or server info leaks, leaving existing invites unchanged.

---

<a id="dashboard"></a>

## DSB Dashboard API Tests (`#23505` / `#23504` / `#23591` / `#23570`)

### Run Commands

| Scenario / Suite                                | Command                                                                                                                                               |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full Dashboard API suite (`dev`)                | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/dashboard`                                       |
| Part 3 positive smoke & exports (`dev`)         | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/dashboard/dashboard.positive.api.spec.ts`        |
| Part 3 negative & RBAC security (`dev`)         | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/dashboard/dashboard.negative.api.spec.ts`        |
| `#23591` Pending & Refused positive (`dev`)     | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/dashboard/pending-rejected.positive.api.spec.ts` |
| `#23591` Pending & Refused negative/BVA (`dev`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/dashboard/pending-rejected.negative.api.spec.ts` |
| `#23570` Funnel `with_worked` positive (`dev`)  | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/dashboard/with-worked.positive.api.spec.ts`      |
| `#23570` Funnel `with_worked` negative (`dev`)  | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/dsb/dashboard/with-worked.negative.api.spec.ts`      |
| Via unified runner (`dev` smoke)                | `npm run run:tests -- api --env=dev --tag=@dsb_crm_api,@smoke`                                                                                        |
| DSB-DASH-012 live dashboard                     | `npm run run:tests -- --env=prod --tag=@prod_safe --spec=tests/api/dsb/dashboard/pending-rejected.positive.api.spec.ts`                               |

### Coverage Summary

- **`dashboard.positive.api.spec.ts`** (`[DSB-DASH-001..007]`, `[DSB-DASH-011]`, `@prod_safe`; `@smoke` on `001`–`002`):
    - `[DSB-DASH-001]` Verifies `losses.segments` has exact 4 keys (`no_apply`, `pending`, `noshow`, `cancelled`) without `worked`, while `funnel`/`kpis`/`quality` retain `worked`, `with_confirmed >= with_worked`, and `#23494` funnel legends.
    - `[DSB-DASH-002]` Verifies descending ranking on `locations/` (created shifts DESC), `people/` (`by_location`, `by_category`), and paginated `people/locations/` + `people/categories/` (`installed/total` DESC).
    - `[DSB-DASH-003..006]`, `[DSB-DASH-011]` Validates all 4 XLSX exports (`people/locations/export/`, `people/categories/export/`, `people/staff/export/`, `outcomes/export/`): `POST` & `GET` support, MIME/filename, sheet name, header layout, numeric `0.00%` percentage format, full dataset ignoring `limit=1`, `—` empty-cell placeholders, text-stored `+380...` phone cells, FSM `Статус` codes, and `client[]`/`search`/`ordering` filters.
    - `[DSB-DASH-007]` Verifies unknown `client` UUIDs are safely ignored.
- **`dashboard.negative.api.spec.ts`** (`[DSB-DASH-008..010]`, `@mutating`, `@security`):
    - `[DSB-DASH-008]` Unauthenticated `401` + zero info leak across all 10 dashboard & export routes.
    - `[DSB-DASH-009]` Non-CRM RBAC (`HR`, `Contractor`) blocked with `403` + zero info leak across all 10 routes.
    - `[DSB-DASH-010]` Malformed and reversed date ranges return `400`/`422` without info leaks.
- **`pending-rejected.positive.api.spec.ts`** (`[DSB-DASH-012..015]`, `[DSB-DASH-028]`, `#23591`):
    - `[DSB-DASH-012]` (`@prod_safe`, `@smoke`) Verifies `POST` & `GET /v1/tenants/dashboard/pending/` schema parity, Agent & Tenant Admin read access, pagination, unknown `client[]` safety, and strict no-PII-leak in `rejected_by`.
    - `[DSB-DASH-013]` (`@mutating`) Live lifecycle: `applied` shift appears with `rejected_by: null`, increments `pending_summary.count` & `funnel.leaks.apply_not_confirmed`; after HR refuse stays in `/pending/` with `position: "HR"`, decrements `pending_summary.count`, retains `apply_not_confirmed`, and cleans up in `afterEach`.
    - `[DSB-DASH-014]` (`@mutating`) Role mapping & exclusions: Agent refuse → `position: "агент"`, Tenant Admin refuse → `position: "адміністратор"`, assigned shift excluded from `/pending/`.
    - `[DSB-DASH-015]` (`@mutating`) Period filtering by shift start date and `client[]` store UUID filtering.
    - `[DSB-DASH-028]` (`@mutating`) Strict `rejected_by.reason` exact match against the selected refuse reason text.
- **`pending-rejected.negative.api.spec.ts`** (`[DSB-DASH-016..018]`, `[DSB-DASH-029]`, `#23591`):
    - `[DSB-DASH-016]` (`@prod_safe`, `@security`) Unauthenticated & invalid-token `401` on `POST` & `GET /pending/` with zero info leak.
    - `[DSB-DASH-017]` (`@mutating`, `@security`) Non-CRM RBAC (`HR`, `Contractor`) blocked with `403` on `POST` & `GET /pending/`.
    - `[DSB-DASH-018]` (`@mutating`, `@boundary`, `@security`) Data-driven BVA & SQLi/XSS fuzzing on `/pending/` filter body with zero 500s or info leaks.
    - `[DSB-DASH-029]` (`@mutating`, `@boundary`, `test.fail`) Tracks known minor bug `#125668`: non-existent calendar date `2026-02-30` returns HTTP `500` instead of `400`.
- **`with-worked.positive.api.spec.ts`** (`[DSB-DASH-019..024]`, `#23570`):
    - `[DSB-DASH-019]` (`@prod_safe`, `@smoke`) Verifies `POST` & `GET /v1/tenants/dashboard/` parity for Tenant Admin and Agent, `with_worked >= with_rated`, `leaks.worked_not_rated === with_worked - with_rated`, updated `funnel.legends.with_worked` tokens, and typed `kpis.worked` schema.
    - `[DSB-DASH-020]` (`@mutating`) Full contractor FSM progression (`applied` → `assigned` → `working` → `completed` → `reported` → `agreed` without star rating) verifying exact deltas on `with_worked`, `with_rated`, `worked_not_rated`, and `agreed_assignments`.
    - `[DSB-DASH-021]` (`@mutating`) Direct status updates without contractor transition (`#23510`): `assigned` → direct `agreed` increments both `with_worked` & `with_rated` (+1); `assigned` → direct `completed` increments only `with_worked` (+1).
    - `[DSB-DASH-022]` (`@mutating`) Transition history retention: shifts reaching `reported` or `completed` retain `with_worked` (+1) even if status later changes to `cancelled`.
    - `[DSB-DASH-023]` (`@mutating`) Shift-level deduplication (`amount: 2`): 2 agreed contractors increment `with_worked` & `with_rated` by `+1` (`agreed_assignments` `+2`); mixed `agreed` + `miss_work` increments by `+1`.
    - `[DSB-DASH-024]` (`@mutating`) Excluded statuses (`refused`, `miss_work`, `cancelled`, `withdrawn`) never increment `with_worked`, `with_rated`, or `agreed_assignments`.
- **`with-worked.negative.api.spec.ts`** (`[DSB-DASH-025..027]`, `#23570`):
    - `[DSB-DASH-025]` (`@mutating`, `@security`) RBAC & Auth guard: unauthenticated & invalid JWT receive `401`; HR, Supervisor, and Contractor receive `403` on `POST` & `GET /v1/tenants/dashboard/` with zero server info leak.
    - `[DSB-DASH-026]` (`@mutating`, `@boundary`, `@security`) Data-driven BVA & OWASP API8 SQLi/XSS fuzzing on `POST` & `GET /v1/tenants/dashboard/` returning `400`/`422` with zero 5xx or info leaks.
    - `[DSB-DASH-027]` (`@prod_safe`, `@security`) Foreign/unknown `client` UUID returns `200` with zero funnel counters and zero cross-tenant leakage.

---

<a id="demo-tenant"></a>

## DSB DEMO Tenant Logic, Isolation & Availability API Tests (`#23635`)

> **Source of Truth:** Redmine [#23635](https://redmine.eco-n-tech.co.uk/issues/23635). Verifies the `DEMO Retail Group` tenant (`dev`), Sales/Admin/Agent/HR/Supervisor/Contractor flows, Dashboard KPIs, cross-tenant isolation (DEMO ↔ Fora), and all critical multi-tenancy constraints documented in `#23635`.

### Run Commands

| Scenario / Suite                                            | Command                                                                                                              |
| :---------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------- |
| Seed DEMO tenant on `dev`                                   | `npx tsx scripts/seed-demo-tenant.ts --env=dev`                                                                      |
| All DEMO Tenant API tests (`staging` — Озерний торг)        | `npm run run:tests -- api --env=staging --spec=tests/api/dsb/demo-tenant`                                            |
| All DEMO Tenant API tests (`dev` — DEMO Retail Group)       | `npm run run:tests -- api --env=dev --spec=tests/api/dsb/demo-tenant`                                                |
| Positive E2E & Dashboard (`DSB-DEMO-001..007, 011..012`)    | `npm run run:tests -- api --env=staging --spec=tests/api/dsb/demo-tenant/demo-tenant.positive.api.spec.ts`           |
| Negative, Isolation & Chain BOLA (`DSB-DEMO-008..010, 013`) | `npm run run:tests -- api --env=staging --spec=tests/api/dsb/demo-tenant/demo-tenant.negative.api.spec.ts`           |
| Full Multi-Tenant Security Matrix (`DSB-ISO-001..017`)      | `npm run run:tests -- api --env=staging --spec=tests/api/dsb/demo-tenant/demo-tenant-isolation.negative.api.spec.ts` |

### Coverage Summary

- **`demo-tenant.positive.api.spec.ts`** (`@dsb_api @mutating @regression @positive @orders`):
    - `[DSB-DEMO-001]` Verifies `DEMO Retail Group` tenant profile (`GET /v1/tenants/me/`).
    - `[DSB-DEMO-002]` Verifies all Sales/Admin/Agent accounts (`D2.1`–`D2.3`) authenticate and resolve the DEMO tenant.
    - `[DSB-DEMO-003]` Verifies `DEMO Маркет №1..3` stores, category hourly rates, HR contacts (`D5.1`–`D5.3`), and Supervisor (`D5.4`).
    - `[DSB-DEMO-004]` Verifies all 6 DEMO contractors (`D6.1`–`D6.6`) exist with specializations and authenticate via OTP.
    - `[DSB-DEMO-005]` Verifies full live E2E cycle inside DEMO (HR creates order → CRM invites → contractor confirms → starts/ends shift → HR confirms & rates).
    - `[DSB-DEMO-006]` Verifies seeded multi-state orders/shifts (`D7`) in CRM orders list.
    - `[DSB-DEMO-007]` Verifies DEMO Dashboard (`overview`, `locations`, `people`, `pending`, `outcomes`) returns non-empty, consistent KPIs.
- **`demo-tenant.negative.api.spec.ts`** (`@dsb_api @mutating @regression @negative @security`):
    - `[DSB-DEMO-008]` Verifies cross-tenant isolation between DEMO and Fora (stores, orders, contractors).
    - `[DSB-DEMO-010]` Verifies unauthenticated `401` and cross-role `403` RBAC boundaries on tenant endpoints.
- **`demo-tenant-isolation.negative.api.spec.ts`** (`@dsb_api @mutating @regression @negative @security`):
    - `[DSB-ISO-001]`–`[DSB-ISO-012]` Full 15-vector fail-by-design (`DEMO ↔ Fora`) multi-tenant security matrix: Tenant Switch Spoofing, Billing/PDF BOLA, Dashboard Filter Poisoning, Orders/Shifts/Invites BOLA, Contractors PII/Notes/History/Audit BOLA, Dubidoc/Passport & `/media/` leak, Companies/Contacts/Prices/Autocomplete BOLA, Tenant Admin Objects BOLA, Relationship Orders/Promotions/WS Notifications, Public Open Feed isolation, `#23635` global uniqueness collisions, and Shared Contractor notes/shifts/ratings isolation (fails RED whenever a hole or collision exists).

---

<a id="onboarding"></a>

## DSB Manager Onboarding Checklist API Tests (`#23348`, `#23580`)

> **Source of Truth:** Redmine [#23348](https://redmine.eco-n-tech.co.uk/issues/23348) (FE) & [#23580](https://redmine.eco-n-tech.co.uk/issues/23580) (BE). Verifies `GET/POST /v1/users/contact-person/onboarding/`, `/v1/users/supervisor/onboarding/`, `/v1/users/portal-features/`, `/me/`, and the complete repeatable `0% -> 100% -> celebration_seen` lifecycle on the dedicated test supervisor (`DSB_FORA_SUPERVISOR_PHONE`).

### Run Commands

| Scenario / Suite                                               | Command                                                                                                            |
| :------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------- |
| All DSB Onboarding API tests (dev)                             | `npm run run:tests -- api --env=dev --spec=tests/api/dsb/onboarding`                                               |
| Positive + Full 0%-100% E2E (`API-ONBOARD-001..002, 004, 006`) | `npm run run:tests -- api --env=dev --spec=tests/api/dsb/onboarding/onboarding.positive.api.spec.ts`               |
| Negative, RBAC & Order Boundaries (`API-ONBOARD-003, 005`)     | `npm run run:tests -- api --env=dev --spec=tests/api/dsb/onboarding/onboarding.negative.api.spec.ts`               |
| API-ONBOARD-001 live reads                                     | `npm run run:tests -- --env=prod --tag=@prod_safe --spec=tests/api/dsb/onboarding/onboarding.positive.api.spec.ts` |

### Coverage Summary

- **`onboarding.positive.api.spec.ts`** (`@dsb_hr_api @mutating @regression @positive @orders`):
    - `[API-ONBOARD-001]` Verifies `portal-features` (`onboarding_checklist.business`, no `crm` key), `/me/` non-leak + `can_access_hr_applications`, strict `GET /onboarding/` 3-key Zod contract, and query-param invariance.
    - `[API-ONBOARD-002]` Verifies `POST /onboarding/` `{ action: "start" }` idempotency, persistence, and resistance to mass-assignment (`started: false`, `celebration_seen`, legacy keys).
    - `[API-ONBOARD-004]` Full repeatable `0% → 25% → 50% → 75% → 100% → POST celebration_seen` lifecycle on freshly reset supervisor (`DSB_FORA_SUPERVISOR_PHONE`): verifies scope isolation from manager's orders, `applied`/`withdrawn` non-completion of `pick_workers`, `assigned` completion, `completed` vs `reported` gate on `confirm_shift`, `agreed` → `rate_workers`, duplicate rating `400`, and live `POST celebration_seen` idempotency.
    - `[API-ONBOARD-006]` Edge transitions on freshly reset supervisor: assigned-then-rejected shift (`rejected`) monotonically preserves `pick_workers.done=true`, and `compliance` shift confirmation completes `confirm_shift` and unlocks `rate_workers.available=true`.
- **`onboarding.negative.api.spec.ts`** (`@dsb_hr_api @mutating @regression @negative @boundary @security @orders`):
    - `[API-ONBOARD-003]` Rejects invalid/legacy/BVA/fuzz `POST` actions with `400 {"detail":"Unknown action."}` and enforces cross-role (`403`), agent (`403`), and unauthenticated/invalid-JWT (`401`) boundaries.
    - `[API-ONBOARD-005]` Verifies supervisor calling `/contact-person/onboarding/` (`403`), invalid supervisor `POST` non-mutation (`400`), `refused` non-completion of `pick_workers`, `deleted` order exclusion (`create_order.done=false`), premature `POST celebration_seen` at `0%` (`200`, `celebration_seen=true` without mutating `started`/steps), and `archived` order boundary (`create_order.done=true`, `pick_workers.available=false`).

---

<a id="order-card"></a>

## DSB Order Card API Tests (#23703)

### Run Commands

| Suite          | DEV command                                                                                                 |
| -------------- | ----------------------------------------------------------------------------------------------------------- |
| Targeted suite | `TEST_ENV=dev npm run test:api -- tests/api/dsb/order-card --workers=1 --repeat-each=1`                     |
| Positive       | `TEST_ENV=dev npm run test:api -- tests/api/dsb/order-card/order-card.positive.api.spec.ts --repeat-each=1` |
| Negative       | `TEST_ENV=dev npm run test:api -- tests/api/dsb/order-card/order-card.negative.api.spec.ts --repeat-each=1` |

### Coverage Summary

[Redmine #23703](https://redmine.eco-n-tech.co.uk/issues/23703)

- Positive scenarios cover feed/detail parity, filtered pagination, overnight slots, partial withdrawal, group withdrawal, and reapplication with persisted state checks.
- Negative scenarios cover missing orders, date and selection validation, atomic rejection, deactivation, duplicate applications, and authenticated actor isolation.
- Tests use isolated DEV/staging orders and acquire leases for shared OTP accounts. Teardown uses the cleanup registry.

---

<a id="promo-campaigns"></a>

## DSB Promo Campaigns API Smoke Tests (`#23656`)

> **Source of Truth:** Redmine [#23656](https://redmine.eco-n-tech.co.uk/issues/23656) (BE) / [#23679](https://redmine.eco-n-tech.co.uk/issues/23679) (FE)

### Run Commands

| Scenario / Suite                             | Command                                                                                                            |
| :------------------------------------------- | :----------------------------------------------------------------------------------------------------------------- |
| All Promo Campaigns smoke (`staging`)        | `npm run run:tests -- api --env=staging --spec=tests/api/dsb/promo-campaigns`                                      |
| All Promo Campaigns smoke (`prod`, `@prod`)  | `npm run run:tests -- api --env=prod --spec=tests/api/dsb/promo-campaigns`                                         |
| Read-only & security only (`prod_safe`)      | `npm run run:tests -- api --env=prod --spec=tests/api/dsb/promo-campaigns --tag=@prod_safe`                        |
| Positive CRUD lifecycle (`staging` / `prod`) | `npm run run:tests -- api --env=staging --spec=tests/api/dsb/promo-campaigns/promo-campaigns.positive.api.spec.ts` |

### Coverage Summary

- **`promo-campaigns.positive.api.spec.ts`**:
    - `[DSB-PROMO-001]` (`@prod`, `@prod_safe`, `@smoke`) Validates `GET /v1/tenants/promo-campaigns/`, detail `GET /<id>/`, `GET /<id>/report/` totals, and XLSX `GET /<id>/report/export/`.
    - `[DSB-PROMO-002]` (`@prod`, `@mutating`, `@smoke`) Full CRUD smoke on a far-future `scheduled` campaign (`POST` create → `PATCH` update → `POST deactivate/` → `POST activate/` → `GET report/` → `GET report/export/` → `DELETE` cleanup).
    - `[DSB-PROMO-005]` (`@mutating`, `@regression`) Pre-start `deactivate` frees dates, allows editing while disabled, `activate` restores `scheduled`, `DELETE` returns `204` then `404` and frees dates for reuse, plus deleting a disabled-before-start campaign.
    - `[DSB-PROMO-011]` (`@mutating`, `@regression`) Positive BVA: same-day range, `40`-char `badge_text`, `255`-char `name`/`description`, omitted default `reward_type`, and full `client_ids` replacement (`A → B → A`).
    - `[DSB-PROMO-013]` (`@mutating`, `@regression`) Search by `name`/`description`, literal punctuation, `status` filter + search combo, `limit=1` disjoint pagination, and past-last empty page.
    - `[DSB-PROMO-014]` (`@mutating`, `@regression`) Adjacent non-overlapping date ranges on the same location both succeed (`201`).
    - `[DSB-PROMO-015]` (`@mutating`, `@regression`) Mobile API feed/detail/shifts/invites reflect scheduled campaign badge, clear on `deactivate`, and restore on `activate`.
    - `[DSB-PROMO-016]` (`@mutating`, `@regression`) Empty report totals, valid ZIP `.xlsx` magic bytes (`PK\x03\x04`), and `404` on unknown detail/report IDs.
- **`promo-campaigns.negative.api.spec.ts`**:
    - `[DSB-PROMO-003]` (`@prod`, `@prod_safe`, `@smoke`, `@security`) Enforces `401` (anon/invalid JWT) and `403` (contractor) on `/v1/tenants/promo-campaigns/`.
    - `[DSB-PROMO-004]` (`@prod`, `@mutating`, `@smoke`, `@boundary`) Rejects `badge_text` > 40 chars, empty `client_ids: []`, and reversed dates (`date_to < date_from`) with `400`.
    - `[DSB-PROMO-006]` (`@mutating`, `@regression`) Rejects overlapping dates on the same location with `400` and exact `conflicts[]` (`client_id`, `campaign_id`), preserving the original campaign.
    - `[DSB-PROMO-007]` (`@mutating`, `@regression`) Verifies `finished` campaigns reject `DELETE`, `PATCH`, `activate`, and `deactivate` with `400` and stay unchanged.
    - `[DSB-PROMO-008]` (`@mutating`, `@regression`, `@security`) Verifies Agent can read (`200`) but receives `403` on `POST`, `PATCH`, `deactivate`, `activate`, and `DELETE`.
    - `[DSB-PROMO-009]` (`@mutating`, `@regression`) Verifies `disabled`-after-start campaign (`date_from <= today`) rejects `DELETE`, `activate`, and locked-field `PATCH` (`badge_text`, `date_from`) with `400` and stays unchanged.
    - `[DSB-PROMO-010]` (`@mutating`, `@regression`) Verifies `name > 255` rejected (`400`), `active` campaign rejects `DELETE` and locked-field `PATCH` (`date_from`, `badge_text`, `reward_value`) with `400`, and HR role receives `403` on list & create.
    - `[DSB-PROMO-012]` (`@mutating`, `@regression`) Negative BVA (`empty` required fields, `description > 255`, invalid `reward_type`, nondecimal `reward_value`, malformed/nil/`101` `client_ids`) → `400` + `assertNoServerInfoLeak` + `AP-007` safety cleanup.
    - `[DSB-PROMO-017]` (`@mutating`, `@regression`) Server-calculated fields (`status`, `is_active`, `locations_count`, `shifts_count`) cannot be forged on `POST`/`PATCH`, and an `active` campaign covering today blocks overlap with exact `conflicts[]` (`client_id`, `campaign_id`).

Production writes require `DSB_AQTEST_COMPANY_ID` matching the active AQTEST store. Without an ID on dev or staging, exactly one active AQTEST or AQATEST must be identifiable in the returned company list. A failed teardown fails the test.

---

<a id="shift-control"></a>

## DSB Tenant Admin Shift Control API (`tests/api/dsb/shift-control/`)

> **Source of Truth:** Redmine [#23614](https://redmine.eco-n-tech.co.uk/issues/23614)

### Run Commands

| Scope / Scenario                      | Command                                                                                                                 |
| :------------------------------------ | :---------------------------------------------------------------------------------------------------------------------- |
| Full Shift Control API suite (`dev`)  | `npm run run:tests -- --env=dev --spec=tests/api/dsb/shift-control/shift-control.positive.api.spec.ts`                  |
| Positive + Negative API specs (`dev`) | `npm run run:tests -- --env=dev --tag=@dsb_crm_api,@orders`                                                             |
| Prod-safe read-only & auth checks     | `npm run run:tests -- --env=dev --spec=tests/api/dsb/shift-control/shift-control.negative.api.spec.ts --tag=@prod_safe` |
| All DSB CRM API smoke tests           | `npm run run:tests -- --env=dev --tag=@dsb_crm_api,@smoke`                                                              |

### Coverage Summary

- **`shift-control.positive.api.spec.ts`** (`[DSB-SHIFTCTRL-001]`–`[DSB-SHIFTCTRL-009]`, `[DSB-SHIFTCTRL-018]`): Tenant Admin active-tenant scoping, `tab=all_active` vs `tab=archive` + `limit=1` badge counts + filter/pagination composition, `not_worked=true` recall/precision across `miss_work`/`rejected`/past-ended `working` & `paused` with `shift_control_metrics.unclosed`, `confirmation=pending`/`overdue` + AND combination, strict list/detail/status parity (`reported_at`, `confirmation_deadline`, `is_not_worked`), approving not-worked shifts (`agreed`, `is_started=true`, `is_ended=true`, `is_not_worked=false`, `worked: 1, unclosed: 0`), rejecting `miss_work` & `working` (`compliance`), `reported` regression, and `HR`/`Agent` order-shift CRUD RBAC preservation (`[DSB-SHIFTCTRL-018]`).
- **`shift-control.negative.api.spec.ts`** (`[DSB-SHIFTCTRL-010]`–`[DSB-SHIFTCTRL-017]`): OWASP API1/API2/API3/API4/API5/API8 security audit (anon/invalid JWT `401`, HR/Contractor `403`, BFLA no-shift/order-creation `403`, cross-tenant `X-Tenant-ID` spoofing, BOPLA mass assignment, SQLi/XSS/fuzz), time/duration/break/planned-window BVA, closed billing-month lock, and state-machine/idempotency guards.

---

<a id="shift-lifecycle"></a>

## API-тести життєвого циклу змін DSB (`tests/api/dsb/shift-lifecycle/`)

### Команди запуску

| Сценарій / Область                                                                                                                             | CLI-команда                                                                                                                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Повний цикл DSB — Контрактор 1 (за замовчуванням, замовлення зберігається)                                                                     | `npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/full-shift-flow.positive.api.spec.ts"`                                                                                                                                                                 |
| Повний цикл DSB — Контрактор 2 (замовлення зберігається)                                                                                       | `DSB_CONTRACTOR_SLOT=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/full-shift-flow.positive.api.spec.ts"`                                                                                                                                           |
| Повний цикл DSB — 5 годин відпрацювання через `new_time` (швидкий прогін, утримання 2 сек)                                                     | `SHIFT_DURATION_HOURS=5 SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/full-shift-flow.positive.api.spec.ts"`                                                                                                                |
| Повний цикл DSB — з автоматичним очищенням (видаленням) створеного замовлення                                                                  | `npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/full-shift-flow.positive.api.spec.ts" --cleanup`                                                                                                                                                       |
| Повний цикл DSB — Контрактор 2 з усіма параметрами (5 год, утримання 2 сек, автоочищення)                                                      | `DSB_CONTRACTOR_SLOT=2 SHIFT_DURATION_HOURS=5 SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/full-shift-flow.positive.api.spec.ts" --cleanup`                                                                                |
| Недомашній магазин (штрихкод ECC) — Контрактор 3 (Stage, замовлення зберігається)                                                              | `DSB_CONTRACTOR_SLOT=3 npm run run:tests -- api --env=staging --spec="tests/api/dsb/shift-lifecycle/external-store-barcode.positive.api.spec.ts"`                                                                                                                                |
| Недомашній магазин (штрихкод ECC) — Контрактор 4 (Stage, 5 год, автоочищення)                                                                  | `DSB_CONTRACTOR_SLOT=4 SHIFT_DURATION_HOURS=5 SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=staging --spec="tests/api/dsb/shift-lifecycle/external-store-barcode.positive.api.spec.ts" --cleanup`                                                                     |
| Оцінка вже підтвердженої (`agreed`) зміни — позитивні сценарії ([Redmine #23575](https://redmine.eco-n-tech.co.uk/issues/23575))               | `SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/rate-agreed-shift.positive.api.spec.ts" --cleanup`                                                                                                                           |
| Оцінка вже підтвердженої (`agreed`) зміни — негативні, BVA та OWASP Security ([Redmine #23575](https://redmine.eco-n-tech.co.uk/issues/23575)) | `SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/rate-agreed-shift.negative.api.spec.ts" --cleanup`                                                                                                                           |
| Повний набір тестів оцінки `agreed` зміни (Positive + Negative/BVA/Security)                                                                   | `SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/rate-agreed-shift." --cleanup`                                                                                                                                               |
| Усі API-тести DSB за тегом                                                                                                                     | `npm run run:tests -- api --env=dev --tag=@dsb_api`                                                                                                                                                                                                                              |
| AQTEST · одна оплачувана зміна, без автоочищення                                                                                               | `TEST_ENV=prod ALLOW_PROD_MUTATIONS=true SHIFT_DURATION_HOURS=1 SHIFT_DAYS_COUNT=1 CLEANUP_AFTER_TEST=false npx playwright test --config=config/playwright.config.ts --project=api tests/api/dsb/shift-lifecycle/rate-agreed-shift.positive.api.spec.ts --retries=0 --workers=1` |

### Вибір слоту контрактора (1, 2, 3 або 4)

Вибір контрактора для проходження зміни здійснюється через змінну оточення `DSB_CONTRACTOR_SLOT`:

- `DSB_CONTRACTOR_SLOT=1` (за замовчуванням для `full-shift-flow`) — використовує `DSB_CONTRACTOR_1_PHONE` (`+380770000001`).
- `DSB_CONTRACTOR_SLOT=2` — використовує `DSB_CONTRACTOR_2_PHONE` (`+380770000002`).
- `DSB_CONTRACTOR_SLOT=3` (за замовчуванням для `external-store-barcode`, недомашній магазин) — використовує `DSB_CONTRACTOR_3_PHONE` (`+380991499522`).
- `DSB_CONTRACTOR_SLOT=4` (для `external-store-barcode`, недомашній магазин) — використовує `DSB_CONTRACTOR_4_PHONE` (`+380964481862`).

### Доступні змінні та параметри конфігурації

Ви можете комбінувати такі змінні оточення та прапорці перед командою:

| Параметр                     | Опис                                                        | Значення за замовчуванням         | Приклад                         |
| ---------------------------- | ----------------------------------------------------------- | --------------------------------- | ------------------------------- |
| `DSB_CONTRACTOR_SLOT`        | Вибір контрактора (слот 1 або 2)                            | `1`                               | `DSB_CONTRACTOR_SLOT=2`         |
| `SHIFT_DURATION_HOURS`       | Тривалість зміни в годинах, яка встановлюється в `new_time` | `4`                               | `SHIFT_DURATION_HOURS=5`        |
| `SHIFT_WORK_HOLD_SECONDS`    | Реальне очікування активного статусу `working` перед `stop` | `15`                              | `SHIFT_WORK_HOLD_SECONDS=2`     |
| `SHIFT_START_OFFSET_MINUTES` | Зсув старту зміни від поточного часу (у хвилинах)           | `5`                               | `SHIFT_START_OFFSET_MINUTES=10` |
| `--cleanup`                  | Автоматичне видалення замовлення після успішного тесту      | вимкнено (замовлення залишається) | `--cleanup`                     |
| `--env=<env>`                | Цільове середовище (`dev`, `staging`, `prod`)               | `dev`                             | `--env=dev`                     |

#### Приклади команд із повним набором параметрів

1. **Контрактор 1 — 5 годин відпрацювання, швидкий прогін (2 секунди утримання) та автоочищення замовлення:**

```bash
SHIFT_DURATION_HOURS=5 SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/full-shift-flow.positive.api.spec.ts" --cleanup
```

2. **Контрактор 2 — 8 годин відпрацювання, зсув старту на 15 хв, без видалення замовлення (для перевірки в адмінці/кабінеті HR):**

```bash
DSB_CONTRACTOR_SLOT=2 SHIFT_DURATION_HOURS=8 SHIFT_START_OFFSET_MINUTES=15 SHIFT_WORK_HOLD_SECONDS=3 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/full-shift-flow.positive.api.spec.ts"
```

3. **Контрактор 2 — повний набір з автоочищенням:**

```bash
DSB_CONTRACTOR_SLOT=2 SHIFT_DURATION_HOURS=5 SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/full-shift-flow.positive.api.spec.ts" --cleanup
```

### Опис тестового покриття

- **`full-shift-flow.positive.api.spec.ts`**:
    - **`[DSB-SHIFT-001]`** — Наскрізний API-флоу життєвого циклу зміни в магазині тенанта DSB без участі CRM-модерації:
        1. Авторизує контрактора вибраного слоту (`DSB_CONTRACTOR_1_PHONE` або `DSB_CONTRACTOR_2_PHONE`) через OTP та перевіряє, що HR і Контрактор належать до одного активного тенанта (`GET /v1/tenants/`).
        2. Перевіряє, що магазин HR має `hr_moderation: false` та `auto_publish: true`, а також перетинає наявні спеціальності контрактора з активним прайсом магазину (`category-prices`), обираючи валідну спеціальність і відповідний погодинний тариф.
        3. HR створює замовлення магазину (`POST /v1/orders/external/`), яке автоматично переходить у статус `active` без необхідності ручної або CRM-модерації.
        4. Контрактор бачить замовлення у відкритому фіді (`GET /v2/orders/order/open/`) і подає заявку (`applied`).
        5. HR підтверджує заявку контрактора (`assigned`).
        6. Контрактор переводить зміну: `start` (`working`) -> утримання `SHIFT_WORK_HOLD_SECONDS` -> `stop` (`completed`) -> `report` (`reported`).
        7. HR виставляє випадкову оцінку від 1 до 5 (`POST /v1/users/contact-person/orders/contractor-shift/{id}/rate/`).
        8. HR остаточно підтверджує зміну у статус `agreed` із передачею `new_time` (наприклад, `05:00:00`), що фіксує 5 годин відпрацювання без потреби чекати 5 годин у реальному часі.
        9. Тест перевіряє розрахунок оплати (`paid_time`, `to_pay`), зміну лічильників профілю контрактора (`completed_shifts_count: +1`, `accepted_offers_count: +1`) та надходження нотифікацій.
        10. Контрактор ніколи не видаляється; створене замовлення видаляється лише за наявності прапорця `--cleanup`.
- **`external-store-barcode.positive.api.spec.ts`**:
    - **`[DSB-SHIFT-002]`** — Наскрізний API-флоу зміни на **недомашньому магазині** через **Location Work Permit** та **Partner ECC сканування штрихкоду**:
        1. Авторизує Контрактора 3 (`+380991499522`) або Контрактора 4 (`+380964481862`), перевіряє, що магазин призначення (`DSB_FORA_DESTINATION_HR_PHONE`) відрізняється від домашнього магазину контрактора та має `external_shift_control: true`.
        2. Фільтрує вакансії виключно з дозволеного списку: `Приймальник товарів`, `Вантажник (денна / нічна зміна)`, `Двірник`.
        3. HR недомашнього магазину створює автопубліковане замовлення → контрактор подається → HR призначає (`assigned`) → автоматично створюється `LocationWorkPermit`.
        4. Partner API (`Authorization: ApiKey ...`) знаходить перміт, переводить `new -> pending -> confirmed` із 13-значним штрихкодом `transfer_code`.
        5. Partner ECC емулює сканування штрихкоду початку зміни (`in_progress` → `working`) та завершення (`completed` → `reported`).
        6. HR виставляє випадкову оцінку (`1..5`) і підтверджує зміну (`agreed`) із `new_time` за плановою тривалістю; контрактор зберігається, ордер видаляється за `--cleanup`.
- **`rate-agreed-shift.positive.api.spec.ts`** ([Redmine #23575](https://redmine.eco-n-tech.co.uk/issues/23575)):
    - **`[DSB-SHIFT-003]`** — HR підтверджує зміну у статус `agreed` без попередньої оцінки (`control_rating: null`), виставляє оцінку `4` із коментарем через `POST /v1/users/contact-person/shift-rating/contractor-shift/{id}/rate/`, перевіряє `status === 'agreed'`, `control_name`, `control_phone` та збереження на `GET`.
    - **`[DSB-SHIFT-004]`** — Гранична максимальна оцінка `5` без `control_comment` для підтвердженої (`agreed`) зміни + перевірка збереження на `GET`.
    - **`[DSB-SHIFT-005]`** — Гранична мінімальна оцінка `1` із коментарем для підтвердженої (`agreed`) зміни + перевірка `control_name`/`control_phone` на `GET`.
- **`rate-agreed-shift.negative.api.spec.ts`** ([Redmine #23575](https://redmine.eco-n-tech.co.uk/issues/23575)):
    - **`[DSB-SHIFT-006]`** — Блокування оцінки у статусах `applied` та `assigned` (`400`, у тексті помилки більше немає `agreed`, `control_rating` лишається `null`).
    - **`[DSB-SHIFT-007]`** — Заборона повторного оцінювання вже оціненої `agreed` зміни через обидва ендпоінти (`/shift-rating/.../rate/` та `/orders/.../rate/` → `400 "Rating has already been submitted for this shift."`, імутабельність оцінки на `GET`).
    - **`[DSB-SHIFT-008]`** — BVA для `control_rating` (`0`, `-1`, `6`, `3.5`, `"abc"`, `null`, `{}`) та ідентифікаторів (`nil UUID` → `404`, невалідний UUID → `400`).
    - **`[DSB-SHIFT-009]`** — OWASP API Security: API2 (відсутній/невалідний JWT → `401`), API5 BFLA (JWT контрактора → `403`), API3 Mass Assignment (ігнорування підмінених `status`/`to_pay`/`control_name`/`control_phone`) та API8 XSS/SQLi-безпека `control_comment`.

---
