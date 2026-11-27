---
name: mobile-test-author
description: Author, inspect, and verify black-box iOS mobile E2E tests for До Справи (DS) and До Справи Бізнес (DSB) on a real iPhone using WebdriverIO, Appium XCUITest, TypeScript, and Allure.
---

# Mobile Test Author Workflow (DS & DSB)

Use this skill whenever asked to create, update, debug, or inspect mobile UI tests for **До Справи (`DS`)** or **До Справи Бізнес (`DSB`)** without access to app source code.

## Phase 1 — Inspect the Live Screen (Black-Box Discovery)

1. Never guess iOS locators. Capture the live screen from the connected iPhone:
    - Ensure Appium is running (`npm run appium`) or run a quick targeted capture via `npm run dump:ds -- <screenName>` / `npm run dump:dsb -- <screenName>`.
2. Read the generated `dumps/<app>-<screen>-*.xml` and view the matching `.png` screenshot.
3. Extract stable locators strictly following `.agents/rules/mobile-aqa.md` priority:
    - `~accessibilityId` (`name` attribute when unique & non-localized)
    - `-ios predicate string:...`
    - `-ios class chain:...`
    - Avoid XPath.

## Phase 2 — Implement Screen Objects

1. Create or update the Screen Object in `DS/screens/<Name>Screen.ts` or `DSB/screens/<Name>Screen.ts`.
2. Extend `BaseScreen` from `@shared/helpers/BaseScreen.js`.
3. Expose clear, intention-revealing methods (`loginWithPhone(...)`, `tapSubmit()`, `isLoaded()`) with `allure.step(...)` descriptions.

## Phase 3 — Write Tests

1. Create or update the spec in `DS/specs/<feature>.spec.ts` or `DSB/specs/<feature>.spec.ts`.
2. Include `@smoke` or `@regression` tag in `describe`, plus `allure.addFeature(...)` and `allure.addSeverity(...)`.
3. Never use `driver.pause()` or raw selectors in specs.

## Phase 4 — Verify on Real iPhone

1. Run static checks: `npm run typecheck && npm run lint`.
2. Execute the spec on the connected iPhone: `npm run test:ds` (or `npm run test:dsb`, optionally `-- --spec ./DS/specs/<file>.spec.ts`).
3. If a test fails, inspect the Allure attachment / `logs/wdio-appium.log`, fix the root cause (never mask with `pause()`), and re-run until green.
