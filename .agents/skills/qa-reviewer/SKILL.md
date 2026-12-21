---
name: qa-reviewer
description: 5-axis automated QA code review for APPDS covering iOS XCUITest standards, Manager Admin API contracts & security, Playwright best practices, flakiness/isolation, and static verification.
---

# QA Code Reviewer (5-Axis Audit)

Use this skill to audit any new or modified test files, Screen Objects, API controllers, or Playwright Page Objects in `APPDS`. Inspect structure, architectural boundaries, and behavior through the diff, affected callers, and static checks. Test execution belongs to the user.

## Audit Axes

### Axis 1 — Mobile iOS (WDIO / Appium XCUITest source)
- [ ] All screens extend `BaseScreen` (`@shared/helpers/BaseScreen.js`).
- [ ] Zero raw selectors in `*.spec.ts` files.
- [ ] Locator priority respected: `~accessibilityId` → `-ios predicate string` → `-ios class chain`. **Zero XPath** unless explicitly justified; no coordinate taps or blind index selection bypassing ambiguous locators.
- [ ] No `driver.pause()` / `browser.pause()` / `driver.debug()`; explicit `waitForDisplayed` / `waitForExist` results are asserted rather than silently ignored.
- [ ] Auth & app state reconciled idempotently in `beforeEach` (Keychain/permissions survive `appium:noReset: true`); system alerts/permissions handled explicitly.
- [ ] Capabilities use configuration for UDID and Team ID. Record real-device behavior that requires user verification.

### Axis 2 — API & Manager Cabinet (`shared/api/`, `tests/api/**/*.api.spec.ts`)
- [ ] Every applicable P0 category in `config/qa-test-standards.json` (`api.categories` & `web_crm_hr.categories`) is covered or explicitly justified as N/A.
- [ ] Responses verify exact status, Zod schema, AND business values — never status-only assertions.
- [ ] Negative scenarios cover 401/403, cross-tenant BOLA, invalid inputs, and idempotency where applicable.
- [ ] `@prod_safe` tests perform **zero mutations** across UI, API clients, fixtures, and hooks (no `POST`/`PUT`/`PATCH`/`DELETE` on real data; `NO_PROD_SAFE_MUTATION`).
- [ ] No hardcoded URLs, tokens, phone numbers, or passwords (all via `getEnv()`); `storageState` files are gitignored; sensitive headers/PII masked before logging (`maskSensitive`) and absent from traces/Allure.
- [ ] Created test data (including safety-net unexpected creates in negative probes) registered in `CleanupRegistry` and cleaned in `afterEach`.

### Axis 3 — Playwright Web (`tests/web/**/pages/`, `tests/web/**/specs/**/*.web.spec.ts`, `shared/web/`)
- [ ] User-facing locators (`getByRole`, `getByLabel`, `getByTestId`) — no brittle CSS chains; `.first()`/`.nth()` do not mask strict-mode ambiguity.
- [ ] Web-first assertions (`await expect(locator).toBeVisible()`) — zero `waitForTimeout()`, zero `if (await el.isVisible())` around assertions, `not.toBeVisible()` only after confirming page load, explicit `timeout` on `toPass()`.
- [ ] Race-free async listeners: `waitForResponse`, `waitForEvent`, and `page.route` are declared **before** the triggering action.
- [ ] Strict TypeScript: no `any`, `@ts-ignore`, or unjustified `as unknown as` outside browser `page.evaluate`; API responses validated with Zod.
- [ ] Worker-safe isolated data, teardown in `finally` / `afterEach` (`AdminWebSession.close()`), zero test-order dependence.

### Axis 4 — Isolation, Anti-Flake & Cross-Layer Sync
- [ ] Safe with `appium:noReset: true` (no leftover modal/state leaking into next test).
- [ ] Cross-layer flows seed data via API and verify in clients using `pollUntil()` with explicit timeout (never immediate reads or sleeps).
- [ ] Consistent date formats, timezones, enums, and `null` handling verified across API, Web, and Mobile.
- [ ] Tests are deterministic (no `if/else` branching around flaky UI).

### Axis 5 — Reporting, Imports & Static Gates
- [ ] Logical steps wrapped in `allure.step(...)`, tests carry valid 3-axis tags (`@ds`/`@dsb`/`@ds_api`/… + `@smoke`/`@regression` + `@prod_safe`/`@mutating`) and Redmine URL in `describe`/`test.describe`.
- [ ] Positive (`*.positive.*.spec.ts`) and negative (`*.negative.*.spec.ts`) specs are separated inside feature folders.
- [ ] **Test-only spec files (`SPEC_TESTS_ONLY`, AP-018)**: Zero new inline helpers, types, fixtures, factories, case tables, constants, or reusable setup/teardown inside `*.spec.ts` (move to `support/` or shared modules). Zero new entries added to `config/spec-content-baseline.json` (`SPEC_BASELINE_FROZEN`).
- [ ] Zero deep relative imports (`../../` or `../../../`) — all cross-folder imports use `@config/*`, `@shared/*`, `@ds/*`, `@dsb/*`, `@tests/*` (`npm run imports:check`).
- [ ] `npm run verify` (`typecheck`, `lint`, `format:check`, `imports:check`, `audit:tests`, `registry:check`, `wiki:check`, `repo:map:check`) passes with 0 errors and 0 warnings.

## Output Format
Report findings using Conventional Comments (`blocker(<axis>):`, `issue(<axis>):`, `suggestion(<axis>):`, `nit:`) with exact `file:line`, concrete impact, and specific fix. Verify every finding against surrounding code before reporting; drop or downgrade unproven blockers.

## Closed-Loop Anti-Pattern Promotion, Author Coaching & MCP Refresh (Mandatory)
Trigger promotion when a pattern occurs **>= 2 times**, OR **1 time** if it causes a secret leak, prod-data mutation, false-green test, or systemic architectural flaw:
1. **Registry:** check `config/qa-anti-patterns.json` for duplicates — if new, add a structured `AP-NNN` entry.
2. **Author Coaching:** update the responsible authoring agent/skill (`.agents/agents/{admin-api-qa,web-qa,mobile-qa}.md`, `.agents/skills/{api-test-author,web-test-author,mobile-test-author}/SKILL.md`, and `docs/golden/README.md` if cross-layer) so future runs do not repeat the mistake.
3. **MCP Knowledge Refresh (when library/standard-related):** verify up-to-date official guidance via **`context7` MCP** (`resolve-library-id` → `query-docs`) or public Big Tech benchmarks via **`perplexity` MCP** (never include internal domains) before updating skills or `config/qa-test-standards.json`.
4. **Mechanical Gate + Eval:** enforce in strict priority order: **existing ESLint rule → ESLint config (`eslint.config.mjs`) → custom AST rule in `scripts/audit-tests.mjs`**, and add a trap in `scripts/eval-harness.mjs` (check the changes with `npm run verify` and leave execution of `npm run eval:harness` to implementation verification).
