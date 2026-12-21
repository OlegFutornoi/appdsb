---
name: api-test-author
description: Author typed API controllers, strict Zod v4 response contracts, positive/negative/boundary API tests, and OWASP API security tests for the Manager Admin Cabinet and Towork backend.
---

# API Test Author Workflow (Manager Admin & Towork API)

Use this skill whenever building or updating backend API clients, contract schemas, Manager Cabinet helpers for mobile E2E tests, or standalone API & security specs.

## Production test data (AP-016, AP-017)

- Require an explicit production store ID and verify the active test store before campaign writes. Never default to the first company.
- Check raw DELETE responses in teardown. Clear a tracked ID only after verified success.

## 1. Architecture & Location
- **API Knowledge Base**: ALWAYS check `docs/api/ds-api-overview.md`, `docs/api/ds-api-key-contracts.md`, or run `npm run api:lookup -- <keyword>` before writing any endpoint call — never guess paths or request payloads!
- **Zod Schemas**: `shared/api/{ds,dsb,common}/schemas/<domain>.schema.ts` using `assertSchema()` (Zod v4 `z.looseObject(...)`). Use `z.lazy(...)` for recursive trees (e.g. categories). NEVER bypass Zod with raw `res.data as SomeType` casts.
- **Controllers**: `shared/api/{ds,dsb,common}/<domain>Api.ts` — separated by project (`ds/`, `dsb/`, or `common/` if shared by both).
- **HTTP Client & Auth**: always build on `HttpClient` (`@shared/api/httpClient.js`) and `AuthManager` (`@shared/api/authManager.js`).
- **Standalone API & Security Tests**: `tests/api/{ds,dsb}/<feature>/*.{positive,negative}.api.spec.ts` (executed via `npm run test:api`, `npm run test:api:ds`, `npm run test:api:dsb`).
- **Imports**: ALWAYS use path aliases (`@config/*`, `@shared/*`, `@ds/*`, `@dsb/*`, `@tests/*`) — NEVER `../` or `../../`.
- **Feature layout & test-only specs (`SPEC_TESTS_ONLY`, AP-018)**: Keep specs and README in the feature root; place feature-only helpers, types, contracts, catalogs, constants, and fixtures in `support/`. Keep `*.spec.ts` focused on test declarations, scenario steps, assertions, hooks, and runner config. **NEVER** add entries to `config/spec-content-baseline.json` (only removals when cleaning legacy files). Register tests only at suite scope, never inside another test callback (AP-019).
- **Night classification**: Resolve expected shift IDs from the seeded local schedule. Use the returned `is_night` field only as the actual value (AP-020).
- **Mandatory 3-Axis Tagging & Multi-Env Portability**: Every test MUST carry a Product/Layer tag (`@ds_api`, `@dsb_api`, `@ds_crm_api`, `@ds_hr_api`, `@dsb_crm_api`, `@dsb_hr_api`), Suite level (`@smoke`/`@regression`), and Env safety (`@prod_safe`/`@mutating`), and read all URLs/credentials/phones from `getEnv()` so it runs identically on `dev`, `staging`, and `prod` via `npm run run:tests -- --env=<env> --tag=<tags>`.

## 2. Mandatory Test Design Standards (Zero False-Positives)
ALWAYS consult `config/qa-test-standards.json` (`api.categories`) AND `config/qa-anti-patterns.json` (`antiPatterns`) before authoring any API or Web test suite so no P0 category is ever omitted and no previously caught anti-pattern is repeated. For every endpoint / feature, cover ALL required dimensions:

1. **Positive + Strict Contract & Business Persistence Validation**:
   - Verify HTTP status (`200`/`201`) and validate the full response shape via `assertSchema(...)`.
   - Assert **every** submitted business field actually persisted (e.g. `first_name`, `last_name`, `city_desired`, `categories`), not just `exists === true`.
   - Add `test.describe.configure({ mode: 'serial' })` when a spec mutates a shared test account.
2. **Negative & Boundary Value Analysis (BVA) — No Auth-Middleware False Positives**:
   - Validation/boundary/duplicate tests MUST expect `[400, 422]` (or `[400, 409]` for duplicates) — **NEVER** accept `401`/`403` in validation tests (otherwise an auth-middleware rejection makes the test pass without ever running serializer validation!).
   - Assert expected validation error keys or message patterns in `res.data` (e.g. `expect(res.data).toHaveProperty('categories')`).
   - Always test the full **Boundary Value Analysis (BVA) Matrix**:
     - **Scalars / Strings**: missing (`{}`), empty (`""`), `null`, literal `"undefined"` / `"null"` / `"NaN"`, whitespace-only & zero-width (`"\u200B"`), `min-1`, `min`, `max`, `max+1`, invalid enums, malformed/non-existent UUIDs, type confusion (number/boolean/object/array mismatches).
     - **Collections / Multi-selects** (e.g. `categories`, `roles`, `skills`, `items`): `0` items (`[]`), `1` item (min valid), multiple items (typical), **ALL available items (full max collection — e.g. every approved specialization from catalog)**, duplicate IDs (`[id, id]`), and `null`/wrong-type elements inside the array (`[null, 123]`).
3. **OWASP API Security Probes** (load `.agents/skills/api-security-testing/SKILL.md` for deeper audits):
   - **Unauthenticated access** to every protected endpoint MUST return `401`.
   - **BFLA (Cross-role authorization)**: lower-privilege role (e.g. Contractor JWT) MUST get `401`/`403` on CRM/Admin/Supervisor endpoints (including `POST`, `DELETE`, and lookup endpoints like `check-phone`).
   - **BOLA / IDOR**: User A MUST NOT read/modify User B's resources.
   - **Mass Assignment (OWASP API3:2023)**: send privileged fields (`is_staff: true`, `is_superuser: true`, `role: 'admin'`, `status: 'approved'`) and verify they are rejected or never persisted.
   - **Fuzzing & Info Disclosure**: SQLi/XSS/oversized/null-byte probes MUST assert **BOTH** `res.status >= 400` AND `res.status < 500` (never `< 500` alone — a `200`/`201` on SQLi/XSS is a critical failure!) and pass `assertNoServerInfoLeak(res.data)`.
4. **Cleanup, Secret Hygiene & Determinism**:
   - Register every created entity in `CleanupRegistry` (`afterEach`) — including safety-net cleanup in negative/security specs if a regression returns `res.ok`.
   - In `deleteByPhoneIfExists` / cleanup helpers, fall back to search if `contractor_id` is null when `exists === true`.
   - **NEVER** interpolate raw `JSON.stringify(res.data)` into thrown `Error` messages — always wrap with `maskSensitive(res.data)` and truncate (`.slice(0, 500)`).
   - **NEVER** use biased `.sort(() => Math.random() - 0.5)` — use `faker.helpers.arrayElements(...)` or Fisher-Yates.
   - Use `pollUntil()` (`@shared/helpers/polling.js`) for async backend state changes.
5. **Search & Filter Testing Standards (AST-Enforced in Pre-Commit)**:
   - **Recall + Precision**: Every positive search/filter test MUST verify BOTH that the target record is returned (recall) AND that **every** returned record actually matches the filter/query (precision) — never `.some(...)` alone (`NO_RECALL_ONLY_SEARCH_ASSERT`).
   - **Deterministic Field Isolation (`@mutating`)**: When an endpoint searches across multiple fields (e.g. title, street, city, company), add a `@mutating` (non-`@prod`) test seeding an entity with disjoint unique tokens per field + `CleanupRegistry` to prove each field is indexed independently (`toHaveLength(1)`).
   - **Case, Substring, Whitespace, Multi-Word & Combined Filters**: Cover `toLowerCase()`/`toUpperCase()`, leading/trailing spaces, multi-word queries, pagination (`offset=0` vs `offset=N` non-overlap), and `search` combined with other filters (`status`, `ordering`).
   - **Zero Filter-Bypass Security Checks (`@mutating`)**: Keep SQLi/XSS/LIKE-wildcard (`%`, `_`) probes out of `@prod_safe` (`NO_PROD_SAFE_FUZZ`). Whenever `200` is allowed for a search security probe, assert `results.length === 0` (SQLi/XSS) or literal-char containment (`%`/`_`) — never status-code-only (`NO_SECURITY_BYPASS_STATUS_ONLY`).
   - **AuthN + RBAC Accuracy**: Always verify `401` for missing/malformed JWT and accurately assert role-scoped visibility (no leaked draft/deleted/cross-tenant records) matching the test title & `README.md`.

## 3. Verification
- Pin exact HTTP status codes verified in Phase 1 (never `[400, 409]` / `[200, 204]`, `AP-014`), never wrap calls in `.catch(() => ({ status: 400 }))` before asserting `< 500`, and never use no-op `pollUntil(async () => true, ...)` (`AP-015`).
- Start new features with `npm run scaffold:spec -- --layer=api --project=ds|dsb --feature=<kebab> --issue=<id>` and copy the shape of the golden exemplar in `docs/golden/README.md`.
- **Finish with `npm run done -- --spec=<spec>.api.spec.ts --env=dev`** (format, registry/wiki sync, `verify`, `test:infra` when needed, `test:prove`: `--repeat-each=3` flake gate + assertion-inversion mutation gate). A test that still passes when its assertions are inverted is vacuous and must be strengthened. Never run `@mutating` specs on `prod`.
