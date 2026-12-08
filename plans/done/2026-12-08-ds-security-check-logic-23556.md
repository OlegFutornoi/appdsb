# DS Security Check Logic (#23556) — Zero-Trust Plan

> **Source of Truth:** Redmine [#23556](https://redmine.eco-n-tech.co.uk/issues/23556) (linked FE: [#23557](https://redmine.eco-n-tech.co.uk/issues/23557), MR [!672](https://gitlab.com/Rybak/towork-python-django/-/merge_requests/672))
> **Plan Mode:** `FULL`
> **Plan Status:** `DONE`
> **Evidence:** `logs/orchestrator/20261208-092021-d0708d/evidence.json` (`status: PASSED`, `gates: PASS`, `review: PASS`, `mutation_status: PASS`, `playwright: 8/8 passed, 0 failed, 0 flaky`)

## Goals & Non-Goals

### Goals

- Verify all backend requirements of Redmine #23556 against Big Tech API testing standards (`config/qa-test-standards.json`):
    1. Company-level security settings edit (`PATCH /api/v1/companies/company/{id}/` via `multipart/form-data`, partial PATCH preservation, strict RBAC).
    2. HR portal bootstrap (`GET /api/v1/companies/company/external/{user_id}/` returning `is_security_check_required` to anon & own HR, `security_name`/`security_contact` ONLY to authenticated own HR, `403` to other roles).
    3. Order-level security inheritance, explicit overrides (`is_security_check_required`, `security_name`, `security_contact`), `PATCH /api/v1/orders/external/{id}/`, and `POST /api/v1/orders/order/{id}/clone/` preservation.
    4. 60-hour rule enforcement (`can_apply` on v1/v2 order shifts, `POST /api/v1/orders/contractor/shifts/apply/` rejection on `< 60h` and atomic rejection on mixed `[<60h, >=60h]` batches, `security_check` status on `>= 60h`, and immediate unlock after CRM `confirm-security-check`).
    5. OWASP API Security Top 10 (API1/API2/API5 RBAC/BOLA, Journal #125370 `[MAJOR]` public `security_name`/`security_contact` leak regression guard across all 6 public endpoints, API8/BVA validation).
- Add typed `CompanySecurityApi` controller, strict Zod v4 schemas, data-driven boundary/security catalog, positive & negative API specs, feature `README.md`, and synced registry/wiki.

### Non-Goals (Out of Scope)

- Frontend CRM / HR Web UI / Mobile iOS UI automation (covered by separate FE ticket [#23557](https://redmine.eco-n-tech.co.uk/issues/23557)).
- Changing `can_apply` semantics for anonymous users on `v1|v2` shifts (explicitly deferred to a separate ticket by PO in Journal #125462).
- Modifying backend Django source code (this repository is black-box AQA; discovered backend gaps are documented in **Findings & Discovered Weak Spots**).

## Verified Facts (Evidence Ledger)

| Fact / Contract                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Verification Source / Command                                   | Status     |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------- | :--------- |
| `PATCH /v1/companies/company/{id}/` (`multipart/form-data`) updates `is_security_check_required`, `security_name`, `security_contact`; partial PATCH preserves unset fields                                                                                                                                                                                                                                                                                                   | Live `dev` probe + `docs/api/.cache/ds-openapi.json`            | `VERIFIED` |
| RBAC on `/v1/companies/company/{id}/`: `agent` -> `200`, `hr` -> `403`, `contractor` -> `403`, `anon` -> `401`                                                                                                                                                                                                                                                                                                                                                                | Live `dev` probe                                                | `VERIFIED` |
| `GET /v1/companies/company/external/{hrUserId}/`: `hr` (own `user_id`) -> `200` with all 3 fields; `anon` -> `200` with `is_security_check_required` only (no `security_name`/`security_contact`); `agent` & `contractor` -> `403`                                                                                                                                                                                                                                            | Live `dev` probe + Swagger `v1_companies_company_external_read` | `VERIFIED` |
| `POST /v1/orders/external/` inherits company security settings when omitted; explicit `is_security_check_required: false` overrides company `true` (`can_apply: true` on `+2h`); explicit `security_name` with empty `security_contact: ""` keeps `security_contact: ""`; `POST /v1/orders/order/{id}/clone/` preserves all 3 fields                                                                                                                                          | Live `dev` probe + Swagger `OrderCreate`/`OrderHR`              | `VERIFIED` |
| Zero leak of `security_name` or `security_contact` (top-level and nested `client`) across all 6 public endpoints (`v1/v2 order/{id}`, `v1/v2 order/{id}/shifts`, `v1/v2 order/open`) for both `anon` and `contractor`                                                                                                                                                                                                                                                         | Live `dev` probe                                                | `VERIFIED` |
| 60h rule: unverified contractor sees `can_apply: false` for `+2h` and `+59h`, `can_apply: true` for `+61h` on both `v1` & `v2` shifts; apply on `+2h`, `+59h`, or mixed `[+2h, +61h]` returns `400 {"shifts":{"<id>":["Security check required. Only shifts starting in 60 hours or later are available."]}}`; apply on `+61h` returns `200` with `status: "security_check"`; after CRM `confirm-security-check`, `+2h` flips to `can_apply: true` and apply succeeds (`200`) | Live `dev` probe                                                | `VERIFIED` |
| BVA on `PATCH /v1/companies/company/{id}/`: `security_name` 256 chars -> `400`; `is_security_check_required="notabool"` -> `400`; `security_contact` 300 chars / `"not-a-phone"` -> `200` (backend gap documented below)                                                                                                                                                                                                                                                      | Live `dev` probe                                                | `VERIFIED` |
| Existing API clients `shared/api/common/ordersApi.ts`, `shared/api/common/shiftsApi.ts`, `shared/api/ds/contractorsApi.ts`, `shared/helpers/cleanupRegistry.ts` exist and reuse `getEnv()`                                                                                                                                                                                                                                                                                    | `read_file`                                                     | `VERIFIED` |
| Proposed IDs `[API-SECCHECK-001]` .. `[API-SECCHECK-008]` have zero collisions in `docs/test-registry.json`                                                                                                                                                                                                                                                                                                                                                                   | Checked `docs/test-registry.json`                               | `VERIFIED` |

## Architectural Trade-offs

- **Option A (Chosen):** Dedicated `shared/api/ds/companySecurityApi.ts` + strict Zod v4 schemas (`shared/api/ds/schemas/companySecurity.schema.ts`) + declarative data-driven case catalog (`shared/helpers/securityCheckCases.ts`), driving two focused specs (`tests/api/ds/security-check/security-check.positive.api.spec.ts` and `security-check.negative.api.spec.ts`).
    - _Pros:_ Clean separation of DS company security & multipart PATCH logic from shared `OrdersApi`; O(1) cost to add new public leak endpoints, RBAC roles, or BVA rows; strict Zod validation with zero `as Type` casts; safe company-state snapshot & restore helper in `finally`.
    - _Cons:_ Adds 3 small shared files.
- **Option B (Rejected):** Inline `fetch()` calls and hardcoded assertions inside a single spec file or bloating `shared/api/common/ordersApi.ts`.
    - _Why rejected:_ Violates Single Responsibility, Rule of Three, and `mobile-aqa.md` (requires separate positive/negative specs and reusable API controllers).
- **10x Change-Cost & Negative Constraints:** Adding a new public endpoint to the leak guard or a new BVA input requires editing only `shared/helpers/securityCheckCases.ts`; DO NOT hardcode repeated endpoint/BVA/RBAC tables inline in `*.spec.ts`, and NEVER leave `AQATEST` company security fields mutated (always snapshot & restore in `finally`).

## Tasks & Dependency Graph

### T1: Typed Schemas, API Controller & Data-Driven Catalog `[parallel]`

- **Files:**
    - Create: `shared/api/ds/schemas/companySecurity.schema.ts`
    - Create: `shared/api/ds/companySecurityApi.ts`
    - Create: `shared/helpers/securityCheckCases.ts`
- [x] Step 1: Create strict Zod v4 schemas in `shared/api/ds/schemas/companySecurity.schema.ts` (`companySecurityDetailSchema`, `companySecurityUpdateSchema`, `companyExternalBootstrapSchema`, `orderSecurityShiftItemSchema`, `orderHrSecurityDetailSchema`, `applySecurityErrorSchema`).
- [x] Step 2: Create `CompanySecurityApi` in `shared/api/ds/companySecurityApi.ts` covering `getCompany`, `patchCompanyMultipart` (using `FormData` + `fetch` or multipart helper with `maskSensitive` error handling), `restoreCompanySecurity`, `getCompanyExternalBootstrap`, `getOrderShifts` (`v1`/`v2`), `getPublicOrderDetail` (`v1`/`v2`), `getPublicOpenOrders` (`v1`/`v2`), `getHrOrderDetail`, `getCrmAgentOrderDetail`, `applyToShiftsRaw`, and recursive `assertNoSecurityContactLeak`.
- [x] Step 3: Create `shared/helpers/securityCheckCases.ts` with `SECURITY_PUBLIC_ENDPOINTS`, `COMPANY_PATCH_BVA_CASES`, and `SECURITY_FUZZ_STRINGS`.
- [x] Step 4: Verify via: `npm run typecheck`

### T2: Positive API Test Suite `[depends: T1]`

- **Files:**
    - Create: `tests/api/ds/security-check/security-check.positive.api.spec.ts`
- **Test IDs & Tags:**
    - `[API-SECCHECK-001]` `@ds_api @mutating @smoke @positive @orders`
    - `[API-SECCHECK-002]` `@ds_api @mutating @regression @positive @orders`
    - `[API-SECCHECK-003]` `@ds_api @mutating @regression @positive @orders`
    - `[API-SECCHECK-004]` `@ds_api @mutating @smoke @positive @orders`
- [x] Step 1: Implement `[API-SECCHECK-001]` — `PATCH /v1/companies/company/{id}/` (`multipart/form-data`), partial `PATCH` preservation, `GET` persistence, and `GET /v1/companies/company/external/{hrUserId}/` own HR bootstrap returning all 3 fields.
- [x] Step 2: Implement `[API-SECCHECK-002]` — `POST /v1/orders/external/` inheritance of company security defaults, verification on `GET /v1/orders/external/{id}/` & `GET /v1/orders/crm/agent/order/{id}/`, and `POST /v1/orders/order/{id}/clone/` preservation.
- [x] Step 3: Implement `[API-SECCHECK-003]` — Order-level overrides (`is_security_check_required: false` overriding company `true` -> `can_apply: true` on `+2h`; partial contact override `security_name` only with `security_contact: ""`; `PATCH /v1/orders/external/{id}/` toggling security fields).
- [x] Step 4: Implement `[API-SECCHECK-004]` — Full 60h rule lifecycle on fresh unverified contractor (`DS_CONTRACTOR_2_PHONE` via `acquireSlotLease` + `CleanupRegistry`): `+2h` & `+59h` have `can_apply: false` on `v1`/`v2`, `+61h` has `can_apply: true`; apply `+61h` -> `200` & `status: "security_check"`; CRM `confirm-security-check` -> `+2h` flips to `can_apply: true` and apply `+2h` succeeds (`200`).
- [x] Step 5: Ensure `test.describe.serial` (because tests toggle `AQATEST` company security settings) and `finally` always restores original company security settings + cleans up all created orders & contractor via `CleanupRegistry`.
- [x] Step 6: Verify via: `npx playwright test tests/api/ds/security-check/security-check.positive.api.spec.ts`

### T3: Negative, Boundary & OWASP Security API Test Suite `[depends: T1]`

- **Files:**
    - Create: `tests/api/ds/security-check/security-check.negative.api.spec.ts`
- **Test IDs & Tags:**
    - `[API-SECCHECK-005]` `@ds_api @prod_safe @regression @negative @security`
    - `[API-SECCHECK-006]` `@ds_api @mutating @smoke @negative @security`
    - `[API-SECCHECK-007]` `@ds_api @mutating @regression @negative @boundary`
    - `[API-SECCHECK-008]` `@ds_api @mutating @regression @negative @boundary`
- [x] Step 1: Implement `[API-SECCHECK-005]` — OWASP API1/API2/API5 RBAC & BOLA matrix on `/v1/companies/company/{id}/` (`anon` 401, `hr` 403, `contractor` 403) and `/v1/companies/company/external/{hrUserId}/` (`agent` 403, `contractor` 403, `anon` 200 without `security_name`/`security_contact`).
- [x] Step 2: Implement `[API-SECCHECK-006]` — Public data-leak regression guard (Journal #125370 `[MAJOR]`): seed company + order with distinct sentinel `security_name`/`security_contact`, assert ZERO leak (top-level and nested `client`) across all 6 endpoints in `SECURITY_PUBLIC_ENDPOINTS` for both `anon` and `contractor`.
- [x] Step 3: Implement `[API-SECCHECK-007]` — 60h enforcement & atomic mixed-batch rejection: unverified contractor applying to `+2h` (`400`), `+59h` (`400`), and mixed batch `[+2h, +61h]` (`400` + verify zero contractor shifts created in `/v1/orders/contractor/shifts/my/`) with strict `applySecurityErrorSchema` and `assertNoServerInfoLeak`.
- [x] Step 4: Implement `[API-SECCHECK-008]` — BVA & API8 fuzzing on `PATCH /v1/companies/company/{id}/` driven by `COMPANY_PATCH_BVA_CASES` & `SECURITY_FUZZ_STRINGS` (`security_name` 256 chars -> `400`, invalid boolean -> `400`, nil UUID -> `404`, SQLi/XSS -> zero `5xx` & `assertNoServerInfoLeak`, restoring company settings in `finally`).
- [x] Step 5: Verify via: `npx playwright test tests/api/ds/security-check/security-check.negative.api.spec.ts`

### T4: Feature README, Registry/Wiki Sync & Full Verification `[depends: T2, T3]`

- **Files:**
    - Create: `tests/api/ds/security-check/README.md`
    - Modify: `docs/test-registry.md`
    - Modify: `docs/test-registry.json`
- [x] Step 1: Write `tests/api/ds/security-check/README.md` with Run Commands table first, then concise coverage summary for `[API-SECCHECK-001..008]`.
- [x] Step 2: Run `npm run registry:sync && npm run wiki:sync && npm run repo:map`.
- [x] Step 3: Verify via: `npm run verify && npm run test:infra`

## Review Focus (Top Failure Modes)

1. **Company-state pollution across parallel workers:** `AQATEST` company's `is_security_check_required` is shared across tests; specs MUST run serially (`test.describe.serial`), acquire `acquireSlotLease` when using `DS_CONTRACTOR_2_PHONE`, and ALWAYS snapshot + restore original company security settings in `finally`.
2. **False-positive public leak guard:** Checking only top-level keys (like the rejected MR test in Journal #125370) misses nested `client.security_contact`; `assertNoSecurityContactLeak()` MUST recursively walk the entire JSON response for both key names AND sentinel values.
3. **Mixed-batch partial apply bypass:** Checking only HTTP `400` on `[+2h, +61h]` without verifying `listMyShiftsForOrder` is empty could miss a partial DB write; `[API-SECCHECK-007]` MUST assert zero shifts were created.
4. **Timezone / boundary drift on 60h shifts:** Using local clock without `Europe/Kyiv` formatting or picking `+59h59m` causes flaky boundary crossings; use deterministic `+2h`, `+59h` (strictly `< 60h`), and `+61h` (strictly `> 60h`) formatted in `Europe/Kyiv`.
5. **Prettier / Registry / AST audit drift:** Never pass `{ tag: [...] }` as 2nd argument to `test(...)` (breaks registry parser); put canonical 3-axis tags in `test.describe` or inline in title, zero `as Type` casts, zero `../../` imports.

## Findings & Discovered Weak Spots

- **[GAP / OWASP API4 & Data Integrity — Backend]:** `PATCH /api/v1/companies/company/{id}/` accepts arbitrary non-phone strings (e.g. `"not-a-phone"`) AND unbounded strings (300+ chars) in `security_contact` with `200 OK`, whereas `security_name` enforces `max_length=255` (`400`) and Figma / Journal #125283 specify `security_contact` as a phone number (`+380`). Recommended backend fix: add `max_length` (e.g. 64 or 255) and phone/contact format validation on `security_contact` (on both `Client` and `Order`).
- **[KNOWN / DEFERRED — Journal #125462]:** `can_apply: true` is returned for anonymous users on `GET /v1|v2/orders/order/{id}/shifts/` even on security-check orders with `< 60h` shifts; PO confirmed this will be addressed in a separate ticket.
- **[FIXED & VERIFIED — Journal #125370]:** Public leak of `client.security_name` / `client.security_contact` on `GET /v1/orders/order/{id}/` and Ukrainian/English mixed validation message on `apply` are both fixed and verified live on `dev`.
