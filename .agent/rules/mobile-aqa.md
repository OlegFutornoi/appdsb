# Mobile E2E Automation Standards (APPDS — DS & DSB)

These rules govern all test code in this repository (WebdriverIO v9 + Appium + XCUITest + TypeScript, black-box TestFlight iOS testing).

## 1. Architecture & Boundaries

- **`DS/`**: Screens (`DS/screens/`), components, test data, and specs (`DS/specs/`) specific to **До Справи** (`com.towork`).
- **`DSB/`**: Screens (`DSB/screens/`), components, test data, and specs (`DSB/specs/`) specific to **До Справи Бізнес** (`ua.com.dospravy.business.app`).
- **`shared/`**: App-agnostic helpers (`BaseScreen`, `appLifecycle`), gestures, and shared UI components. Never import `DS/` into `DSB/` or vice versa.
- All screens MUST extend `BaseScreen` from `@shared/helpers/BaseScreen.js`.
- Test specs (`*.spec.ts`) MUST NOT contain raw selectors — all selectors belong in Screen Objects.

## 2. iOS XCUITest Locator Priority (Strict)

Always prefer fast, native XCUITest locators in this exact order:

1. **Accessibility ID**: `~myElementId` (fastest, most resilient).
2. **iOS Predicate String**: `-ios predicate string:type == "XCUIElementTypeButton" AND label == "Увійти"`
3. **iOS Class Chain**: `-ios class chain:**/XCUIElementTypeCell[1]/XCUIElementTypeStaticText`
4. **NEVER use XPath** on iOS unless there is truly no native alternative (XPath is slow and brittle on XCUITest).

## 3. Synchronization & Anti-Flake

- **NEVER use `driver.pause()` or `browser.pause()`** (enforced by `wdio/no-pause` ESLint rule).
- Always use explicit waits (`waitForDisplayed`, `waitForEnabled`, `waitForExist`, `driver.waitUntil`).
- Remember `appium:noReset` is `true` for TestFlight builds — tests must leave the app in a clean/predictable state or use `relaunchApp()` from `@shared/helpers/appLifecycle.js`.

## 4. Reporting & Observability

- Wrap logical user actions in `allure.step('...', async () => { ... })`.
- Tag suites with `@smoke`, `@regression`, or feature tags in `describe(...)`.
- Add `allure.addFeature(...)` and `allure.addSeverity(...)` to tests.

## 5. Code Quality

- Strict TypeScript (`noEmit`, no `any`).
- Every change must pass `npm run lint` and `npm run typecheck` before commit.
- Never commit `.env`, `dumps/`, `logs/`, `allure-results/`, or `allure-report/`.
