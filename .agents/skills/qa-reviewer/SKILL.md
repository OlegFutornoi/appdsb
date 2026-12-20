---
name: qa-reviewer
description: 5-axis automated QA code review for APPDS covering iOS XCUITest standards, Manager Admin API contracts & security, Playwright best practices, flakiness/isolation, and static verification.
---

# QA Code Reviewer (5-Axis Audit)

Use this skill to audit any new or modified test files, Screen Objects, API controllers, or Playwright Page Objects in `APPDS`.

## Audit Axes

### Axis 1 — Mobile iOS (XCUITest / WDIO)
- [ ] All screens extend `BaseScreen` (`@shared/helpers/BaseScreen.js`).
- [ ] Zero raw selectors in `*.spec.ts` files.
- [ ] Locator priority respected: `~accessibilityId` → `-ios predicate string` → `-ios class chain`. **Zero XPath** unless explicitly justified.
- [ ] No `driver.pause()` / `browser.pause()` / `driver.debug()`.

### Axis 2 — API & Manager Cabinet (`shared/api/`, `tests/api/**/*.api.spec.ts`)
- [ ] Every applicable P0 category in `config/qa-test-standards.json` (`api.categories` & `web_crm_hr.categories`) is covered or explicitly justified as N/A.
- [ ] No hardcoded URLs, tokens, phone numbers, or passwords (all via `getEnv()`).
- [ ] Sensitive headers/fields masked before logging (`maskSensitive`).
- [ ] Created test data registered in `CleanupRegistry` and cleaned in `afterEach`.
- [ ] Critical responses validated with `zod` schemas.

### Axis 3 — Playwright Web (`admin/pages/`, `admin/specs/*.web.spec.ts`, `shared/web/`)
- [ ] User-facing locators (`getByRole`, `getByLabel`, `getByTestId`) — no brittle CSS chains.
- [ ] Web-first assertions (`await expect(locator).toBeVisible()`) — zero `waitForTimeout()`.
- [ ] `AdminWebSession.close()` guaranteed in `finally` / `afterEach`.

### Axis 4 — Isolation & Anti-Flake
- [ ] Safe with `appium:noReset: true` (no leftover modal/state leaking into next test).
- [ ] Cross-system sync uses `pollUntil()` instead of sleeps.
- [ ] Tests are deterministic (no `if/else` branching around flaky UI).

### Axis 5 — Reporting, Imports & Static Gates
- [ ] Logical steps wrapped in `allure.step(...)`, tests tagged (`@smoke` / `@regression` / `@negative`).
- [ ] Positive (`*.positive.spec.ts`) and negative (`*.negative.spec.ts`) specs are separated inside feature folders.
- [ ] **Test-only spec files (`SPEC_TESTS_ONLY`, AP-018)**: Zero new inline helpers, types, fixtures, factories, case tables, constants, or reusable setup/teardown inside `*.spec.ts` (move to `support/` or shared modules). Zero new entries added to `config/spec-content-baseline.json` (`SPEC_BASELINE_FROZEN`).
- [ ] Zero deep relative imports (`../../` or `../../../`) — all cross-folder imports use `@config/*`, `@shared/*`, `@ds/*`, `@dsb/*`, `@admin/*` (`npm run imports:check`).
- [ ] `npm run lint`, `npm run typecheck`, `npm run imports:check`, and `npm run registry:check` pass with 0 errors.

## Output Format
Report findings grouped by severity (**Blocker**, **Major**, **Minor**) with exact file paths and line numbers, then propose or apply concrete fixes.

## Closed-Loop Anti-Pattern Promotion (Mandatory)
Whenever review catches a recurring/standard QA mistake (silent conditional skips, raw `as Record<string, unknown>` entity casts bypassing Zod, UTC calendar mismatches, non-retrying snapshot assertions, missing cleanup on negative probes, etc.):
1. Check `config/qa-anti-patterns.json` — if the pattern is new, propose/add a structured `AP-NNN` entry.
2. Specify the exact update needed in the authoring agent/skill (`.agents/agents/*`, `.agents/skills/*`).
3. Specify the exact mechanical AST guardrail rule to add to `scripts/audit-tests.mjs` so the pattern is blocked automatically on every future `npm run verify` and Husky pre-commit.
