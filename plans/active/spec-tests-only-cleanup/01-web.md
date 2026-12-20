# SPEC_TESTS_ONLY Cleanup Plan — Layer 1: Web (`tests/web/`)

> **Plan Status:** `VERIFIED`
> **Implementation Commit:** `1a90d4f`
> **Scope:** `10` files / `20` legacy baseline declarations in `config/spec-content-baseline.json`
> **Rule:** `SPEC_TESTS_ONLY` (`AP-018`) — [coding-guardrails.md](../../../.agents/rules/coding-guardrails.md)
> **Order:** 1 of 4 (`web` → `e2e` → `api` → `mobile`)

## 1. Conditions & Requirements (Mandatory for Any Agent/Model)

1. **What may stay inside `*.spec.ts`:**
    - `import` statements
    - `test.describe(...)` / `describe(...)` blocks
    - `test(...)` / `it(...)` declarations, scenario steps, and assertions
    - `test.beforeEach` / `test.afterEach` / `test.beforeAll` / `test.afterAll` hooks
    - Runner configuration (`test.setTimeout(...)`, `test.describe.configure(...)`)
    - Uninitialized hook-shared `let` declarations (`let orderId: string;`)
2. **What MUST be moved out of `*.spec.ts`:**
    - Helper functions, `function` declarations, arrow-function helpers (including those defined _inside_ `test()` or hooks)
    - `type`, `interface`, `enum`, `class` declarations
    - Constants, case tables, payload builders, fixtures, factories, reusable setup/teardown
3. **Where to put extracted code:**
    - Feature-local code → `<feature>/support/<name>.support.ts` (or `<name>.cases.ts` / `<name>.fixture.ts`).
    - Keep the feature folder root strictly to `*.spec.ts` and `README.md`.
    - Reuse existing `shared/helpers/` or `pages/` if already shared across features.
4. **Hard Prohibitions:**
    - **DO NOT** change test behavior, assertions, timeouts, Test IDs (`[CRM-...]`, `[HR-...]`), tags (`@ds_crm`, `@prod_safe`, `@mutating`, etc.), or `test.describe` Redmine URLs.
    - **DO NOT** use deep relative imports (`../../`). Always use path aliases (`@config/*`, `@shared/*`, `@tests/*`).
    - **DO NOT** add any new entry to `config/spec-content-baseline.json` (`SPEC_BASELINE_FROZEN` will block the commit).
    - **DO** remove the cleaned file's key completely from `config/spec-content-baseline.json` once all its violations are extracted (`SPEC_BASELINE_STALE` enforces this).
5. **No test logic drift:** Prefer moving code verbatim with explicit types (no `any`) and minimal diff.

## 2. Step-by-Step Algorithm per File

For each unchecked file below:

1. Open the `*.spec.ts` file and identify every non-test declaration (top-level, suite-level, and inside test/hook callbacks).
2. Create `<feature>/support/<specBase>.support.ts` (or append to the feature's existing `support/` file if one exists) and move those declarations there with `export`.
3. Import the moved symbols in the `*.spec.ts` file via `@tests/web/.../support/...js`.
4. Delete that file's entry from `config/spec-content-baseline.json`.
5. Run `node scripts/audit-tests.mjs <path-to-spec>` and confirm `zero AST guardrail violations`.
6. Mark `[x]` in the checklist below.

## 3. Target Files Checklist (`10` files, `20` items)

- [x] `tests/web/ds/crm/specs/order-cancel-guard/order-cancel-guard.negative.web.spec.ts` (`1`)
- [x] `tests/web/ds/crm/specs/order-cancel-guard/order-cancel-guard.positive.web.spec.ts` (`1`)
- [x] `tests/web/ds/crm/specs/order-clone/order-clone.positive.web.spec.ts` (`1`)
- [x] `tests/web/ds/crm/specs/order-search/order-search.positive.web.spec.ts` (`8`)
- [x] `tests/web/ds/crm/specs/withdrawn-apply-requests/withdrawn-apply-requests.positive.web.spec.ts` (`1`)
- [x] `tests/web/ds/hr/specs/order-cancel-guard/order-cancel-guard.positive.web.spec.ts` (`1`)
- [x] `tests/web/dsb/crm/specs/dashboard/pending-rejected.positive.web.spec.ts` (`1`)
- [x] `tests/web/dsb/crm/specs/dashboard/with-worked.positive.web.spec.ts` (`1`)
- [x] `tests/web/dsb/crm/specs/promo-campaigns/promo-campaigns.positive.web.spec.ts` (`1`)
- [x] `tests/web/dsb/hr/specs/onboarding-checklist/onboarding-checklist.positive.web.spec.ts` (`4`)

## 4. Verification Gates (Run Before Finishing Layer 1)

```bash
npx prettier --write tests/web config/spec-content-baseline.json
npm run typecheck
npm run lint
npm run imports:check
npm run audit:tests
npm run registry:check
npm run wiki:check
npm run repo:map:check
```

Optional runtime smoke (when `dev` env credentials are available):

```bash
npm run test:crm -- --list
npm run test:hr -- --list
```

## 5. Done Criteria

- All 10 checkboxes above are `[x]`.
- Zero `tests/web/` keys remain in `config/spec-content-baseline.json`.
- All static gates above exit with code `0` and `0` warnings.

## Findings

- VERIFIED: 10/10 файлів, 20 записів вилучено. Playwright зібрав 20 сценаріїв, CRM-ORDERSEARCH-001 та HR-ONBOARD-001 пройшли по одному разу на dev. `npm run verify` та `npm run test:infra` пройшли (16/16 infra). Redmine URL вказано безпосередньо в назвах suites.
