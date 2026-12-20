---
trigger: always_on
---

# QA Automation Standards (APPDS — DS, DSB & Manager Admin)

These rules govern all test code in this repository:
- **Mobile iOS (TestFlight)**: WebdriverIO v9 + Appium + XCUITest + TypeScript
- **Manager Admin (API-first + Optional Web UI)**: Typed `HttpClient` + Playwright Test + Zod

## 1. Architecture & Boundaries
All tests live under a single unified root **`tests/`**:
- **`tests/mobile/ds/`**: iOS screens (`screens/`) & specs (`specs/`) for **До Справи** (`com.towork`).
- **`tests/mobile/dsb/`**: iOS screens (`screens/`) & specs (`specs/`) for **До Справи Бізнес** (`ua.com.dospravy.business.app`).
- **`tests/web/ds/{crm,hr}/`** & **`tests/web/dsb/{crm,hr}/`**: Manager/Agent CRM & HR/Business Web portals separated by product (`pages/` & `specs/<feature>/`).
- **`tests/api/ds/`** & **`tests/api/dsb/`**: Backend API contract & OWASP security tests separated by project (`<feature>/*.{positive,negative}.api.spec.ts`), plus **`tests/api/infra/`** for shared framework self-tests.
- **`tests/e2e/ds/`** & **`tests/e2e/dsb/`**: Cross-system E2E tests separated by project (`<feature>/*.{positive,negative}.e2e.spec.ts`).
- **`shared/`**: Reusable infrastructure (`BaseScreen`, `appLifecycle`, `deviceState`, `httpClient`, `authManager`, `polling`, `cleanupRegistry`, `AdminWebSession`).
- **`plans/`**: Feature test plans in `plans/active/`. **Strict Chat Brevity:** Put all plans, checklists, tables, and detailed analysis ONLY in `plans/active/*.md`; in chat reply in **1–2 short sentences** + clickable link to the file (never dump walls of text in chat).
- Never import `tests/mobile/ds/` into `tests/mobile/dsb/` or vice versa.
- Test specs (`*.spec.ts`) MUST NOT contain raw selectors — all selectors live in Screen Objects / Page Objects.
- **Test Files Contain Only Tests (`SPEC_TESTS_ONLY`, AP-018)**: Keep `*.spec.ts` focused on imports, suite/test declarations, scenario steps, assertions, hooks, runner config, and uninitialized hook-shared `let` state. Move helpers, types, classes, fixtures, factories, case tables, constants, and reusable setup/teardown into `support/` or shared modules. **NEVER** add new entries to `config/spec-content-baseline.json` (frozen baseline; only removals are allowed).
- **Strict Project & Feature Folder Structure (Specs + README + Optional `support/`)**: NEVER place `*.spec.ts` files or feature folders directly in the root of `specs/`, `tests/api/`, or `tests/e2e/`. Always separate by project (`tests/api/{ds,dsb}/<feature>/`, `tests/e2e/{ds,dsb}/<feature>/`, `tests/mobile/{ds,dsb}/specs/<feature>/`; only `tests/api/infra/` is allowed for framework self-tests). Feature spec roots MUST contain **ONLY `*.spec.ts` files and `README.md`** — place feature-local helpers, fixtures, catalogs, or contracts inside a `support/` subfolder (or shared code in `shared/helpers/`, API clients in `shared/api/`, Screen Objects in `screens/`, Page Objects in `pages/`).
- **Separate Positive & Negative Specs**: Always keep positive scenarios (`*.positive.*.spec.ts`) and negative/boundary scenarios (`*.negative.*.spec.ts`) in separate spec files within each feature folder.
- **Zero Deep Relative Imports (`../../`)**: NEVER use multi-level relative imports like `../../` or `../../../`. ALWAYS use TypeScript path aliases (`@config/*`, `@shared/*`, `@ds/*`, `@dsb/*`, `@tests/*`). Enforced by ESLint `no-restricted-imports` and `npm run imports:check` in Husky.
- **Mandatory Test Case IDs, Strict Tag Taxonomy & Registry**: Every `it(...)` / `test(...)` title MUST start with a unique ID `[PREFIX-FEATURE-NNN]` (e.g. `[DS-AUTH-001]`, `[DSB-SMOKE-001]`, `[API-AUTH-001]`, `[CRM-ORDER-001]`, `[HR-SHIFT-001]`) and carry valid tags from the 3 mandatory axes (enforced by `npm run registry:check` in Husky):
  - **Product / Layer (required):** `@ds`, `@dsb`, `@ds_crm`, `@ds_hr`, `@dsb_crm`, `@dsb_hr`, `@ds_api`, `@dsb_api`, `@ds_crm_api`, `@ds_hr_api`, `@dsb_crm_api`, `@dsb_hr_api`
  - **Suite Level (required):** `@smoke`, `@regression`
  - **Env Safety (required):** `@prod_safe` (read-only / safe on prod) or `@mutating` (creates/modifies/deletes data or fuzzes)
  - **Env Eligibility (optional):** `@prod` (explicitly approved for `--env=prod`; tests without `@prod` NEVER run on PROD, and `--env=prod` auto-enables company-scoped hard-delete cleanup)
  - **Type & Feature (optional):** `@positive`, `@negative`, `@boundary`, `@security`, `@auth`, `@registration`, `@orders`, `@profile`, `@launch`
  - **Canonical Tag Order & Multiline Format:** Always list suite tags one per line with axis comments in strict priority order: **Product/Layer → Env (`@prod`) → Safety (`@prod_safe`/`@mutating`) → Level (`@smoke`/`@regression`) → Type (`@positive`/`@negative`/`@boundary`/`@security`) → Feature (`@auth`/`@orders`/…)**.
  - After adding/editing specs, run `npm run registry:sync` to keep `docs/test-registry.md` and `docs/test-registry.json` synced.
- **Mandatory Issue Traceability (Plans & Tests):** Whenever work originates from a Redmine issue (or ticket URL), ALWAYS include the full issue URL (and linked BE/FE issue URLs if paired) in:
  1. The plan header in `plans/active/*.md` (`> **Source of Truth:** Redmine [#<id>](https://redmine.eco-n-tech.co.uk/issues/<id>)`).
  2. Every automated spec file's `describe(...)` / `test.describe(...)` title (e.g. `'DSB Dashboard Part 3 API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23505'`).
- **Mandatory Feature `README.md` & Auto-Generated `wiki/`**: Every test feature folder containing `*.spec.ts` MUST have a `README.md` with:
  1. **Run Commands FIRST** — a clean, scannable table mapping each test/scenario to its exact CLI command (including `--env=dev` and `--cleanup` where applicable).
  2. **Short Coverage Description** — concise explanation of each spec file and its `[ID]` cases.
  - After adding or editing specs/READMEs, run `npm run wiki:sync` to regenerate `wiki/` (verified by `npm run wiki:check`).
- **Multi-Environment Portability**: NEVER hardcode URLs, Bundle IDs, phones, OTPs, or credentials in tests — always read from `getEnv()` / `requireMobileEnv()` so any test runs identically on `dev`, `staging`, and `prod` via `npm run run:tests -- --env=<env> --tag=<tags>`.

## 2. iOS XCUITest Locator Priority (Strict)
1. **Accessibility ID**: `~myElementId`
2. **iOS Predicate String**: `-ios predicate string:type == "XCUIElementTypeButton" AND label == "Увійти"`
3. **iOS Class Chain**: `-ios class chain:**/XCUIElementTypeCell[1]/XCUIElementTypeStaticText`
4. **NEVER use XPath** on iOS unless no native locator exists.

## 3. Manager Admin Strategy & Hybrid API + UI Pattern (Big Tech Standard)
- **Hybrid API + UI Principle (Mandatory):** Follow the industry Test Pyramid / Playwright / Cypress Hybrid pattern (`config/qa-test-standards.json` → `WEB_HYBRID_API_UI_PATTERN` & `docs/adr/ADR-002-api-first-seeding-and-cleanup.md`):
  - **API for Setup & Teardown:** Any prerequisite flow that is *not* the subject of the test (e.g., creating orders, registering test contractors, toggling company settings, advancing statuses, cleaning up test data) MUST be executed via typed `shared/api/{ds,dsb,common}/*` clients — NEVER click through unrelated multi-step UI wizards.
  - **UI Strictly for Visual / Interactive Scope:** Use Playwright (`tests/web/`) ONLY for the screens, visual indicators, and interactive user actions actually under test (e.g., Moderation review, Security Check confirmation UI, Filters/Search DOM parity).
  - **Dual Verification:** After UI mutations, assert both the intercepted HTTP request/DOM update AND persisted backend state via API.
- Use `AdminWebSession` (Playwright) only when testing real-time Admin UI behavior (e.g., WebSocket updates) or flows without clean API endpoints.
- Always register created backend entities in `CleanupRegistry` and clean them up in `afterEach` / `finally`.
- Mask secrets/tokens in all logs and Allure attachments.

## 4. Synchronization, Anti-Flake & Test Independence
- **NEVER use `driver.pause()`, `browser.pause()`, or `page.waitForTimeout()`**.
- Use explicit UI waits, web-first assertions, and `pollUntil()` (`@shared/helpers/polling.js`) for async Mobile ↔ Backend synchronization.
- Remember `appium:noReset: true` for TestFlight builds — use `activateApp()` / `relaunchApp()` cleanly without unnecessary cold restarts inside a suite.
- **Test Independence & Idempotent Auth Preconditions (`beforeEach` / `afterEach`)**: Every non-smoke mobile spec (`tests/mobile/**/specs/**/*.spec.ts`) MUST be 100% independently runnable (`--mochaOpts.grep`) and order-independent. **NEVER** assume auth state only in `before()`. Reconcile auth state idempotently in `beforeEach`:
  - *Authenticated feature specs*: check `isAuthenticated()` / `isGuest()` in `beforeEach`; if logged out, log in (`ensureLoggedIn(...)`); if already logged in, skip OTP login and proceed from the baseline screen.
  - *Auth / Registration specs*: check `isGuest()` in `beforeEach`; if logged in, log out first before starting the test.
  - Always clean up created backend entities immediately in `afterEach` via `CleanupRegistry`. Enforced mechanically by `npm run audit:tests` (`MOBILE_BEFORE_EACH_AUTH_GUARD`).

## 5. Reporting & Quality Gates
- Use `allure.step(...)`, `allure.addFeature(...)`, `allure.addSeverity(...)`, and `@smoke` / `@regression` tags.
- Strict TypeScript (no `any`). Every commit must pass `npm run lint` and `npm run typecheck`.
- Never commit `.env`, `dumps/`, `logs/`, `allure-results/`, `allure-report/`, or `test-results/`.
