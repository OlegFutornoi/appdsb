---
name: mobile-test-author
description: Author, inspect, and verify black-box iOS mobile E2E tests for До Справи (DS) and До Справи Бізнес (DSB) on a real iPhone using WebdriverIO, Appium XCUITest, TypeScript, Zod API cross-checks, and Allure.
---

# Mobile Test Author Workflow (DS & DSB)

Use this skill whenever asked to create, update, debug, or inspect mobile UI tests for **До Справи (`DS`)** or **До Справи Бізнес (`DSB`)** without access to app source code.

## Phase 1 — Inspect the Live Screen (Black-Box Discovery)
1. Never guess iOS locators. Capture the live screen from the connected iPhone via `npm run dump:ds -- <screenName>` / `npm run dump:dsb -- <screenName>`.
2. Read the generated `dumps/<app>-<screen>-*.xml` and view the matching `.png` screenshot.
3. Extract stable locators strictly following `.agents/rules/mobile-aqa.md` priority (`~accessibilityId` → `-ios predicate string` → `-ios class chain`; avoid XPath).

## Phase 2 — Implement Screen Objects
1. Place Screen Objects in `DS/screens/<Name>Screen.ts` or `DSB/screens/<Name>Screen.ts`, extending `BaseScreen`.
2. Expose intention-revealing methods wrapped in `allure.step(...)`.

## Phase 3 — Write Real Engineering Tests (Never Just Click-Throughs)
1. Place specs strictly inside feature subfolders and **separate positive and negative specs into distinct files**:
   - Positive: `DS/specs/<feature>/<scenario>.positive.spec.ts`
   - Negative / Boundary: `DS/specs/<feature>/<scenario>.negative.spec.ts`
2. Always import via path aliases (`@config/*`, `@shared/*`, `@ds/*`, `@dsb/*`) — NEVER `../../` or `../../../`.
3. Every test title MUST start with a unique ID `[DS-FEATURE-001]` / `[DSB-FEATURE-001]` and carry tags (`@smoke`, `@regression`, `@negative`, `@boundary`).
3. **Real Assertions & Coverage**:
   - **Data Integrity (UI ↔ Backend)**: cross-check what is entered/displayed on iPhone against the real Towork Backend API (`shared/api/admin/*`) whenever applicable.
   - **Positive + Negative + Boundary**: test both happy paths and invalid/boundary inputs (e.g. incomplete phone, wrong OTP, empty fields).
   - **Mobile Lifecycle & Interruptions**: verify state survives `sendToBackgroundAndResume()` (`shared/helpers/deviceState.ts`) and cold `relaunchApp()` (`shared/helpers/appLifecycle.ts`).
   - **Zero `driver.pause()`** and zero raw selectors in specs.

## Phase 4 — Verify on Real iPhone & Sync Registry
1. Run `npm run registry:sync && npm run lint && npm run typecheck && npm run registry:check`.
2. Execute the spec on the connected iPhone: `npx wdio run ./config/wdio.ds.conf.ts --spec ./DS/specs/<feature>/<file>.spec.ts`.
3. On failure, activate `systematic-debugging` and inspect Allure attachments (screenshot, XML, video) + `logs/wdio-appium.log`.
