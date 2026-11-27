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
- **`admin/`**: Standalone Manager Admin tests (`admin/specs/*.api.spec.ts`, `admin/specs/*.web.spec.ts`) & Playwright Page Objects (`admin/pages/`).
- **`e2e/`**: Cross-system specs (`e2e/specs/`) spanning `DS` ↔ `DSB` ↔ `Admin`.
- **`shared/`**: Reusable infrastructure (`BaseScreen`, `appLifecycle`, `httpClient`, `authManager`, `polling`, `cleanupRegistry`, `AdminWebSession`).
- **`plans/`**: Feature test plans (`plans/active/` → `plans/done/`).
- Never import `DS/` into `DSB/` or vice versa.
- Test specs (`*.spec.ts`) MUST NOT contain raw selectors — all selectors live in Screen Objects / Page Objects.
- **Strict Feature Folder Structure**: NEVER place `*.spec.ts` files directly in the root of `DS/specs/`, `DSB/specs/`, `admin/specs/`, or `e2e/specs/`. Always group them into feature subfolders (e.g. `DS/specs/auth/phone-otp-login.spec.ts`, `DS/specs/smoke/app-launch.spec.ts`, `admin/specs/orders/order-crud.api.spec.ts`).
- **Mandatory Test Case IDs & Registry**: Every `it(...)` / `test(...)` title MUST start with a unique ID `[PREFIX-FEATURE-NNN]` (e.g. `[DS-AUTH-001]`, `[DSB-SMOKE-001]`, `[ADMIN-AUTH-001]`, `[E2E-SHIFT-001]`) and include tags (`@smoke`, `@regression`, `@negative`). After adding/editing specs, run `npm run registry:sync` to keep `docs/test-registry.md` and `docs/test-registry.json` synced (enforced by `npm run registry:check` in Husky).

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
