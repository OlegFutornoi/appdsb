# SPEC_TESTS_ONLY Cleanup Plan — Layer 3: API (`tests/api/`)

> **Plan Status:** `VERIFIED`
> **Implementation Commit:** `1a90d4f`
> **Scope:** `56` files / `169` legacy baseline declarations in `config/spec-content-baseline.json`
> **Rule:** `SPEC_TESTS_ONLY` (`AP-018`) — [coding-guardrails.md](../../../.agents/rules/coding-guardrails.md)
> **Order:** 3 of 4 (`web` → `e2e` → `api` → `mobile`)
> **Batching:** Execute in small batches (5–10 files per PR/commit) so diffs stay reviewable.

## 1. Conditions & Requirements (Mandatory for Any Agent/Model)

1. **What may stay inside `*.spec.ts`:**
    - `import` statements
    - `test.describe(...)` blocks
    - `test(...)` declarations, scenario steps, and assertions
    - `test.beforeEach` / `test.afterEach` / `test.beforeAll` / `test.afterAll` hooks
    - Runner configuration (`test.setTimeout(...)`, `test.describe.configure(...)`)
    - Uninitialized hook-shared `let` declarations (`let token: string;`)
2. **What MUST be moved out of `*.spec.ts`:**
    - Helper functions, `function` declarations, arrow-function helpers (including those defined _inside_ `test()` or hooks)
    - `type`, `interface`, `enum`, `class` declarations
    - Constants, case tables, payload builders, Zod schemas, fixtures, factories, reusable setup/teardown
3. **Where to put extracted code:**
    - Feature-local code → `<feature>/support/<name>.support.ts` (follow the clean reference example in `tests/api/ds/order-shift-rates/support/`).
    - Keep the feature folder root strictly to `*.spec.ts` and `README.md`.
    - Shared API schemas belong in `shared/api/{ds,dsb,common}/schemas/` if reused across features.
4. **Hard Prohibitions:**
    - **DO NOT** weaken HTTP status assertions, Zod schemas, `assertNoServerInfoLeak`, or `CleanupRegistry` teardown.
    - **DO NOT** change Test IDs (`[API-...]`), tags (`@ds_api`, `@dsb_api`, `@prod_safe`, `@mutating`, etc.), or Redmine URLs in `test.describe(...)`.
    - **DO NOT** use deep relative imports (`../../`). Always use path aliases (`@config/*`, `@shared/*`, `@tests/*`).
    - **DO NOT** add entries to `config/spec-content-baseline.json` (`SPEC_BASELINE_FROZEN`).
    - **DO** remove each cleaned file's key from `config/spec-content-baseline.json` (`SPEC_BASELINE_STALE`).

## 2. Step-by-Step Algorithm per Batch

1. Pick one batch below (e.g. `tests/api/ds/analytics/*` or `tests/api/infra/*`).
2. For each file, move all non-test declarations verbatim with `export` into `<feature>/support/`.
3. Import via `@tests/api/.../support/...js`.
4. Remove the cleaned files' keys from `config/spec-content-baseline.json`.
5. Run `node scripts/audit-tests.mjs <file>` on each cleaned file and confirm `0` violations.
6. Run the verification gates in Section 4 and mark `[x]` for completed files.

## 3. Target Files Checklist (`56` files, `169` items)

### Batch A — `tests/api/infra/` (`2` files, `6` items)

- [x] `tests/api/infra/guardrails.positive.api.spec.ts` (`2`)
- [x] `tests/api/infra/orchestrator-v2.positive.api.spec.ts` (`4`)

### Batch B — `tests/api/ds/analytics/` & `auth/` & `contractors/` & `crm-logic-v22/` (`10` files, `17` items)

- [x] `tests/api/ds/analytics/product-events.negative.api.spec.ts` (`1`)
- [x] `tests/api/ds/analytics/product-events.positive.api.spec.ts` (`3`)
- [x] `tests/api/ds/analytics/session-analytics.negative.api.spec.ts` (`2`)
- [x] `tests/api/ds/analytics/session-analytics.positive.api.spec.ts` (`2`)
- [x] `tests/api/ds/analytics/session-apply-analytics.positive.api.spec.ts` (`2`)
- [x] `tests/api/ds/auth/crm-auth.negative.api.spec.ts` (`1`)
- [x] `tests/api/ds/auth/crm-auth.positive.api.spec.ts` (`1`)
- [x] `tests/api/ds/contractors/contractor-registration.negative.api.spec.ts` (`2`)
- [x] `tests/api/ds/contractors/contractor-registration.positive.api.spec.ts` (`2`)
- [x] `tests/api/ds/crm-logic-v22/crm-logic-v22.negative.api.spec.ts` (`1`)

### Batch C — `tests/api/ds/feed-*/` (`6` files, `36` items)

- [x] `tests/api/ds/feed-calendar/feed-calendar.negative.api.spec.ts` (`10`)
- [x] `tests/api/ds/feed-calendar/feed-calendar.positive.api.spec.ts` (`9`)
- [x] `tests/api/ds/feed-filters/feed-filters.negative.api.spec.ts` (`4`)
- [x] `tests/api/ds/feed-filters/feed-filters.positive.api.spec.ts` (`9`)
- [x] `tests/api/ds/feed-ranking/feed-ranking.negative.api.spec.ts` (`1`)
- [x] `tests/api/ds/feed-ranking/feed-ranking.positive.api.spec.ts` (`3`)

### Batch D — `tests/api/ds/order-*/` & `manual-security-check/` (`9` files, `40` items)

- [x] `tests/api/ds/manual-security-check/manual-security-check.negative.api.spec.ts` (`1`)
- [x] `tests/api/ds/order-cancel-guard/order-cancel-guard.negative.api.spec.ts` (`1`)
- [x] `tests/api/ds/order-cancel-guard/order-cancel-guard.positive.api.spec.ts` (`1`)
- [x] `tests/api/ds/order-clone/order-clone.negative.api.spec.ts` (`4`)
- [x] `tests/api/ds/order-clone/order-clone.positive.api.spec.ts` (`4`)
- [x] `tests/api/ds/order-lunch/order-lunch.negative.api.spec.ts` (`3`)
- [x] `tests/api/ds/order-lunch/order-lunch.positive.api.spec.ts` (`2`)
- [x] `tests/api/ds/order-search/order-search.negative.api.spec.ts` (`12`)
- [x] `tests/api/ds/order-search/order-search.positive.api.spec.ts` (`10`)

### Batch E — `tests/api/ds/security/` & `shift-lifecycle/` & `shift-withdraw/` (`10` files, `22` items)

- [x] `tests/api/ds/security/auth-security.negative.api.spec.ts` (`2`)
- [x] `tests/api/ds/security/registration-security.negative.api.spec.ts` (`3`)
- [x] `tests/api/ds/shift-lifecycle/full-shift-flow.positive.api.spec.ts` (`1`)
- [x] `tests/api/ds/shift-lifecycle/order-creation.negative.api.spec.ts` (`5`)
- [x] `tests/api/ds/shift-lifecycle/shift-lifecycle.negative.api.spec.ts` (`1`)
- [x] `tests/api/ds/shift-lifecycle/shift-transit.negative.api.spec.ts` (`1`)
- [x] `tests/api/ds/shift-withdraw/crm-withdrawn-apply-requests.negative.api.spec.ts` (`2`)
- [x] `tests/api/ds/shift-withdraw/crm-withdrawn-apply-requests.positive.api.spec.ts` (`3`)
- [x] `tests/api/ds/shift-withdraw/shift-withdraw.negative.api.spec.ts` (`2`)
- [x] `tests/api/ds/shift-withdraw/shift-withdraw.positive.api.spec.ts` (`2`)

### Batch F — `tests/api/dsb/` (`19` files, `48` items)

- [x] `tests/api/dsb/app-version/app-version.positive.api.spec.ts` (`4`)
- [x] `tests/api/dsb/billing/billing.negative.api.spec.ts` (`2`)
- [x] `tests/api/dsb/crm-invites/crm-invites.negative.api.spec.ts` (`2`)
- [x] `tests/api/dsb/crm-invites/crm-invites.positive.api.spec.ts` (`2`)
- [x] `tests/api/dsb/dashboard/dashboard.negative.api.spec.ts` (`2`)
- [x] `tests/api/dsb/dashboard/dashboard.positive.api.spec.ts` (`7`)
- [x] `tests/api/dsb/dashboard/pending-rejected.negative.api.spec.ts` (`2`)
- [x] `tests/api/dsb/dashboard/pending-rejected.positive.api.spec.ts` (`3`)
- [x] `tests/api/dsb/dashboard/with-worked.negative.api.spec.ts` (`1`)
- [x] `tests/api/dsb/dashboard/with-worked.positive.api.spec.ts` (`4`)
- [x] `tests/api/dsb/demo-tenant/demo-tenant-isolation.negative.api.spec.ts` (`2`)
- [x] `tests/api/dsb/demo-tenant/demo-tenant.negative.api.spec.ts` (`3`)
- [x] `tests/api/dsb/demo-tenant/demo-tenant.positive.api.spec.ts` (`5`)
- [x] `tests/api/dsb/onboarding/onboarding.negative.api.spec.ts` (`1`)
- [x] `tests/api/dsb/onboarding/onboarding.positive.api.spec.ts` (`1`)
- [x] `tests/api/dsb/promo-campaigns/promo-campaigns.negative.api.spec.ts` (`3`)
- [x] `tests/api/dsb/promo-campaigns/promo-campaigns.positive.api.spec.ts` (`3`)
- [x] `tests/api/dsb/shift-lifecycle/external-store-barcode.positive.api.spec.ts` (`2`)
- [x] `tests/api/dsb/shift-lifecycle/rate-agreed-shift.negative.api.spec.ts` (`1`)

## 4. Verification Gates (Run After Every Batch)

```bash
npx prettier --write tests/api config/spec-content-baseline.json
npm run typecheck
npm run lint
npm run imports:check
npm run audit:tests
npm run registry:check
npm run wiki:check
npm run repo:map:check
npm run test:infra
```

## 5. Done Criteria

- All 56 checkboxes above are `[x]`.
- Zero `tests/api/` keys remain in `config/spec-content-baseline.json`.
- All static gates and `npm run test:infra` exit with code `0` and `0` warnings.

## Findings

- VERIFIED: 56/56 файлів, 169 записів вилучено пакетами A–F. Playwright зібрав 227 сценаріїв, DSB-DASH-001 та DSB-DASH-002 пройшли по одному разу на dev. `npm run verify` пройшов.
