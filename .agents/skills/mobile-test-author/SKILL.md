---
name: mobile-test-author
description: Author, inspect, and verify black-box iOS mobile E2E tests for До Справи (DS) and До Справи Бізнес (DSB) on a real iPhone using WebdriverIO, Appium XCUITest, TypeScript, Zod API cross-checks, and Allure.
---

# Mobile Test Author Workflow (DS & DSB)

Use this skill whenever asked to create, update, debug, or inspect mobile UI tests for **До Справи (`DS`)** or **До Справи Бізнес (`DSB`)** without access to app source code.

## Phase 1 — Inspect the Live Screen (Black-Box Discovery)
0. New feature? Scaffold first: `npm run scaffold:spec -- --layer=mobile --project=ds|dsb --feature=<kebab> --issue=<id>`, and copy the golden exemplar shape from `docs/golden/README.md`.
1. Never guess iOS locators. Capture the live screen from the connected iPhone via `npm run dump:ds -- <screenName>` / `npm run dump:dsb -- <screenName>`.
2. Read the generated `dumps/<app>-<screen>-*.xml` and view the matching `.png` screenshot.
3. Extract stable locators strictly following `.agents/rules/mobile-aqa.md` priority (`~accessibilityId` → `-ios predicate string` → `-ios class chain`; avoid XPath).

## Phase 2 — Implement Screen Objects (Anti-Flake XCUITest Rules)
1. Place Screen Objects in `tests/mobile/ds/screens/<Name>Screen.ts` or `tests/mobile/dsb/screens/<Name>Screen.ts`, extending `BaseScreen`.
2. Expose intention-revealing methods wrapped in `allure.step(...)`.
3. **NEVER run concurrent `Promise.all` WDA calls (`isDisplayed`, `waitForDisplayed`)** on a single-threaded Appium iOS session — execute checks sequentially with short timeouts to prevent WDA HTTP queue contention and intermittent timeouts.
4. **Dynamic NSPredicate safety**: ALWAYS escape double quotes in interpolated text, prefer exact `label == "${escaped}"` on leaf element types (`XCUIElementTypeStaticText`, `XCUIElementTypeButton`, `XCUIElementTypeCell`) rather than broad `type != "XCUIElementTypeTextField" AND label CONTAINS ...` which can match selected chips or superset names.
5. **No silent fallbacks**: If a picker trigger or button is not found, throw a clear, descriptive `Error` instead of falling through to a misleading timeout on a later element. Wait for picker settle/dismiss between multi-select loop iterations.
6. **Coordinates as last resort only**: Always check native Accessibility IDs (`~Назад`, `~Back`, `~Скасувати`) before falling back to viewport-relative coordinates, and guard coordinate taps so they cannot hit the wrong screen.

## Phase 3 — Write Real Engineering Tests (Never Just Click-Throughs)
1. Place specs strictly inside feature subfolders and **separate positive and negative specs into distinct files**:
   - Positive: `tests/mobile/ds/specs/<feature>/<scenario>.positive.spec.ts`
   - Negative / Boundary: `tests/mobile/ds/specs/<feature>/<scenario>.negative.spec.ts`
2. Always import via path aliases (`@config/*`, `@shared/*`, `@ds/*`, `@dsb/*`, `@tests/*`) — NEVER `../` or `../../`.
   - **Spec contents (`SPEC_TESTS_ONLY`, AP-018)**: Keep `*.spec.ts` strictly to imports, suite/test declarations, scenario steps, assertions, hooks, runner config, and uninitialized hook-shared `let` state. Move helpers, types, fixtures, factories, case tables, constants, and reusable setup/teardown into `support/` (or `screens/` / `shared/helpers/`). **NEVER** add entries to `config/spec-content-baseline.json`.
3. Every test title MUST start with a unique ID `[DS-FEATURE-001]` / `[DSB-FEATURE-001]` and carry valid 3-axis tags (enforced by `npm run registry:check`):
   - **Product (required):** `@ds` or `@dsb`
   - **Suite level (required):** `@smoke` / `@regression`
   - **Env safety (required):** `@prod_safe` or `@mutating`
   - **Type & Feature:** `@positive`, `@negative`, `@boundary`, `@security`, `@auth`, `@registration`, `@orders`, `@profile`, `@launch`
   - NEVER hardcode Bundle IDs, URLs, phones, or OTPs — always use `requireMobileEnv()` / `getEnv()` so every test runs on `dev`, `staging`, and `prod` via `npm run run:tests -- --env=<env> --tag=@ds,@smoke`.
4. **Real Assertions, Sync & Cleanup**:
   - **Data Integrity (UI ↔ Backend) with `pollUntil()`**: ALWAYS wrap Mobile UI → Backend cross-checks in `pollUntil()` (`@shared/helpers/polling.js`) — NEVER do a single unretried API call right after UI submission.
   - **Fail-fast required env**: NEVER silently skip mandatory CRM pre-cleanup, verification, or teardown with `if (env.ADMIN_API_URL)` — fail fast if `ADMIN_API_URL` is missing.
   - **Assert all persisted fields**: verify name, city, and specializations/categories persisted in backend, not just `exists === true`.
   - **CleanupRegistry everywhere**: attach `CleanupRegistry` in `afterEach` for BOTH positive and negative mobile specs that touch test accounts, plus pre-cleanup in `beforeEach`.
   - **Mobile Lifecycle & Interruptions**: verify state survives `sendToBackgroundAndResume()` (`@shared/helpers/deviceState.js`) and cold `relaunchApp()` (`@shared/helpers/appLifecycle.js`).
   - **Zero `driver.pause()`** and zero raw selectors in specs.
   - **Test Independence (`beforeEach` Auth Guard + `afterEach` Cleanup)**: Never rely solely on `before()` for login state under `appium:noReset: true`. Every non-smoke mobile spec MUST reconcile auth state idempotently in `beforeEach` (`ensureLoggedIn(...)` for authenticated suites; `isGuest()` -> `logout()` for auth/registration suites) so any single `it(...)` passes via `--mochaOpts.grep`, and MUST clean up backend entities in `afterEach` via `CleanupRegistry`.

## Phase 4 — Verify on Real iPhone & Sync Registry
1. Run `npm run done -- --spec=<spec>` (format, registry/wiki sync, `verify`; reports the mobile spec as `NOT PROVEN` — it never runs on a simulator or without a device).
2. Execute the spec on the connected iPhone **at least 3×** (flake check, no retries): `npx wdio run ./config/wdio.ds.conf.ts --spec ./tests/mobile/ds/specs/<feature>/<file>.spec.ts`. Record device model + iOS version in the plan.
3. On failure, activate `systematic-debugging` and inspect Allure attachments (screenshot, XML, video) + `logs/wdio-appium.log`.
4. Never use no-op `pollUntil(async () => true, ...)` as a settle window (`AP-015`) or ambiguous HTTP status arrays (`AP-014`). Never claim a mobile test passes without a real-device run you actually executed.
