# QA Automation Standards (APPDS — DS, DSB & Manager Admin)

Governs all test code: **Mobile iOS** (WebdriverIO v9 + Appium XCUITest + TS) and **Manager Admin** (Typed `HttpClient` + Playwright Test + Zod v4). Workflow, plan structure, and chat discipline live in [master-rules.md](master-rules.md); assertion/safety guardrails live in [coding-guardrails.md](coding-guardrails.md).

## 1. Architecture & Boundaries
- **`tests/mobile/{ds,dsb}/`**: iOS `screens/` & `specs/<feature>/` for **До Справи** (`com.towork`) and **До Справи Бізнес** (`ua.com.dospravy.business.app`). Never cross-import `ds/` ↔ `dsb/`.
- **`tests/web/{ds,dsb}/{crm,hr}/`**: Manager CRM & HR Web portals (`pages/` & `specs/<feature>/`).
- **`tests/api/{ds,dsb}/<feature>/`** & **`tests/e2e/{ds,dsb}/<feature>/`**: Backend API and cross-system E2E suites (`*.{positive,negative}.{api,e2e}.spec.ts`); `tests/api/infra/` is reserved for framework self-tests.
- **`shared/`**: Reusable infrastructure (`BaseScreen`, `appLifecycle`, `deviceState`, `httpClient`, `authManager`, `polling`, `cleanupRegistry`, `AdminWebSession`).
- **Feature Folder Discipline**: Never place specs/features in root of `specs/`, `tests/api/`, or `tests/e2e/`. Feature root holds ONLY `*.spec.ts` + `README.md` (Run Commands table first, then coverage summary); feature-local helpers/fixtures/contracts go in `support/`. Keep positive and negative specs in separate files.
- **Test-Only Specs (`SPEC_TESTS_ONLY`, AP-018)**: No raw selectors or inline helpers/types/factories/case tables/constants in `*.spec.ts`; never add entries to `config/spec-content-baseline.json` (removals only).
- **Zero Deep Relative Imports (`../../`)**: Always use TS path aliases (`@config/*`, `@shared/*`, `@ds/*`, `@dsb/*`, `@tests/*`).
- **Multi-Env Portability**: Never hardcode URLs, Bundle IDs, phones, OTPs, or credentials — always use `getEnv()` / `requireMobileEnv()`.

## 2. Test IDs, 3-Axis Tags & Traceability (`npm run registry:check`)
- Every `it()` / `test()` title starts with a unique ID `[PREFIX-FEATURE-NNN]`.
- Every suite carries valid 3-axis tags in canonical multiline order:
  1. **Product/Layer (required):** `@ds`, `@dsb`, `@ds_crm`, `@ds_hr`, `@dsb_crm`, `@dsb_hr`, `@ds_api`, `@dsb_api`, `@ds_crm_api`, `@ds_hr_api`, `@dsb_crm_api`, `@dsb_hr_api`
  2. **Env Eligibility (optional):** `@prod` (only `@prod`-tagged tests run on `--env=prod`; auto-enables company-scoped hard-delete)
  3. **Safety (required):** `@prod_safe` (read-only) or `@mutating` (creates/modifies/deletes/fuzzes)
  4. **Level (required):** `@smoke` or `@regression`
  5. **Type & Feature (optional):** `@positive`, `@negative`, `@boundary`, `@security`, `@auth`, `@registration`, `@orders`, `@profile`, `@launch`
- **Issue Traceability**: Embed full Redmine issue URL in every spec's `describe`/`test.describe` title. Run `npm run registry:sync && npm run wiki:sync` after spec/README edits.

## 3. iOS XCUITest Locator Priority (Strict)
1. **Accessibility ID**: `~myElementId`
2. **iOS Predicate String**: `-ios predicate string:type == "XCUIElementTypeButton" AND label == "Увійти"`
3. **iOS Class Chain**: `-ios class chain:**/XCUIElementTypeCell[1]/XCUIElementTypeStaticText`
4. **Zero XPath** on iOS unless no native locator exists.

## 4. Hybrid API + UI Pattern (`WEB_HYBRID_API_UI_PATTERN`)
- **API for Setup & Teardown**: Seed/clean all prerequisites via typed `shared/api/{ds,dsb,common}/*` clients + `CleanupRegistry` in `afterEach`/`finally` — never click through unrelated UI wizards.
- **UI Strictly for Visual/Interactive Scope**: Use Playwright (`tests/web/`) only for screens/actions under test; use `AdminWebSession` only for real-time Admin UI/WebSocket flows.
- **Dual Verification**: After UI mutations, assert both network/DOM update AND persisted backend state via API. Mask secrets/tokens in all logs and Allure attachments.

## 5. Synchronization, Anti-Flake & Test Independence
- **Zero Hard Sleeps**: Never use `driver.pause()`, `browser.pause()`, or `page.waitForTimeout()`. Use explicit UI waits, web-first assertions, and `pollUntil()` (`@shared/helpers/polling.js`).
- **Idempotent Mobile Auth (`MOBILE_BEFORE_EACH_AUTH_GUARD`)**: Under `appium:noReset: true`, use `activateApp()`/`relaunchApp()` cleanly and reconcile auth state idempotently in `beforeEach` (authenticated specs: `ensureLoggedIn`; auth/reg specs: ensure guest) so every spec runs independently.
- **Reporting & Gates**: Use `allure.step`, `allure.addFeature`, `allure.addSeverity`; strict TS (no `any`); never commit `.env`, `dumps/`, `logs/`, `allure-results/`, `allure-report/`, or `test-results/`.
