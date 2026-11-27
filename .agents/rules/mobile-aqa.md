---
trigger: always_on
---

# QA Automation Standards (APPDS — DS, DSB & Manager Admin)

These rules govern all test code in this repository:
- **Mobile iOS (TestFlight)**: WebdriverIO v9 + Appium + XCUITest + TypeScript
- **Manager Admin (API-first + Optional Web UI)**: Typed `HttpClient` + Playwright Test + Zod

## 1. Architecture & Boundaries
- **`DS/`**: iOS screens (`DS/screens/`) & specs (`DS/specs/`) for **До Справи** (`com.towork`).
- **`DSB/`**: iOS screens (`DSB/screens/`) & specs (`DSB/specs/`) for **До Справи Бізнес** (`ua.com.dospravy.business.app`).
- **`tests/`**: Standard Playwright directory for web portals & backend API:
  - `tests/api/` — Backend API & OWASP security tests (`*.positive.api.spec.ts`, `*.negative.api.spec.ts`)
  - `tests/crm/` — Manager / Agent CRM portal (`pages/` & `specs/`)
  - `tests/hr/` — HR / Business portal (`pages/` & `specs/`)
- **`e2e/`**: Cross-system specs (`e2e/specs/`) spanning `DS` ↔ `DSB` ↔ `CRM/HR`.
- **`shared/`**: Reusable infrastructure (`BaseScreen`, `appLifecycle`, `httpClient`, `authManager`, `polling`, `cleanupRegistry`, `AdminWebSession`).
- **`plans/`**: Feature test plans (`plans/active/` → `plans/done/`).
- Never import `DS/` into `DSB/` or vice versa.
- Test specs (`*.spec.ts`) MUST NOT contain raw selectors — all selectors live in Screen Objects / Page Objects.
- **Strict Feature Folder Structure**: NEVER place `*.spec.ts` files directly in the root of `DS/specs/`, `DSB/specs/`, `tests/api/`, `tests/crm/specs/`, `tests/hr/specs/`, or `e2e/specs/`. Always group them into feature subfolders (e.g. `DS/specs/auth/phone-otp-login.positive.spec.ts`, `DS/specs/auth/phone-otp-login.negative.spec.ts`).
- **Separate Positive & Negative Specs**: Always keep positive scenarios (`*.positive.*.spec.ts`) and negative/boundary scenarios (`*.negative.*.spec.ts`) in separate spec files within each feature folder.
- **Zero Deep Relative Imports (`../../`)**: NEVER use multi-level relative imports like `../../` or `../../../`. ALWAYS use TypeScript path aliases (`@config/*`, `@shared/*`, `@ds/*`, `@dsb/*`, `@tests/*`). Enforced by ESLint `no-restricted-imports` and `npm run imports:check` in Husky.
- **Mandatory Test Case IDs & Registry**: Every `it(...)` / `test(...)` title MUST start with a unique ID `[PREFIX-FEATURE-NNN]` (e.g. `[DS-AUTH-001]`, `[DSB-SMOKE-001]`, `[API-AUTH-001]`, `[CRM-ORDER-001]`, `[HR-SHIFT-001]`, `[E2E-SHIFT-001]`) and include tags (`@smoke`, `@regression`, `@negative`). After adding/editing specs, run `npm run registry:sync` to keep `docs/test-registry.md` and `docs/test-registry.json` synced (enforced by `npm run registry:check` in Husky).

## 2. iOS XCUITest Locator Priority (Strict)
1. **Accessibility ID**: `~myElementId`
2. **iOS Predicate String**: `-ios predicate string:type == "XCUIElementTypeButton" AND label == "Увійти"`
3. **iOS Class Chain**: `-ios class chain:**/XCUIElementTypeCell[1]/XCUIElementTypeStaticText`
4. **NEVER use XPath** on iOS unless no native locator exists.

## 3. Manager Admin Strategy (API-First)
- Prefer direct HTTP calls via `shared/api/admin/*` over driving the Admin Web UI in mobile tests.
- Use `AdminWebSession` (Playwright) only when testing real-time Admin UI behavior (e.g., WebSocket updates) or flows without clean API endpoints.
- Always register created backend entities in `CleanupRegistry` and clean them up in `afterEach`.
- Mask secrets/tokens in all logs and Allure attachments.

## 4. Synchronization & Anti-Flake
- **NEVER use `driver.pause()`, `browser.pause()`, or `page.waitForTimeout()`**.
- Use explicit UI waits, web-first assertions, and `pollUntil()` (`@shared/helpers/polling.js`) for async Mobile ↔ Backend synchronization.
- Remember `appium:noReset: true` for TestFlight builds — use `activateApp()` / `relaunchApp()` cleanly.

## 5. Reporting & Quality Gates
- Use `allure.step(...)`, `allure.addFeature(...)`, `allure.addSeverity(...)`, and `@smoke` / `@regression` tags.
- Strict TypeScript (no `any`). Every commit must pass `npm run lint` and `npm run typecheck`.
- Never commit `.env`, `dumps/`, `logs/`, `allure-results/`, `allure-report/`, or `test-results/`.
