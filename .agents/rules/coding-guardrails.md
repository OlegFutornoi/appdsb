# Coding Agent Guardrails — Zero-Defect QA Standards (APPDS)

Mandatory engineering guardrails for all coding agents (`mobile-qa`, `admin-api-qa`, `web-qa`, main agent). See [mobile-aqa.md](mobile-aqa.md) for architecture/tags and [master-rules.md](master-rules.md) for workflow.

## 1. Zero False-Positive Assertions (Contract-Exact Testing)
- **Spec-only contents (`SPEC_TESTS_ONLY`, `NO_NESTED_TEST_DECLARATION`, AP-018/AP-019)**: Keep helpers/types/fixtures/case tables in `support/` or shared modules; register tests at suite scope (use `test.step` inside tests); never add entries to `config/spec-content-baseline.json`.
- **No conditional assertion gating**: Never wrap assertions in `if (field)` or early-return on empty arrays; missing/empty required data MUST fail.
- **Verify live contracts first**: Cross-check exact URL paths and JSON keys against `shared/api/` or `docs/api/` before writing negative/BVA tests (one fault per negative case).
- **Strict negative status codes (`NO_BARE_LT_500`)**: Never assert `.toBeLessThan(500)` alone or open `4xx` ranges. Pin exact sets (`[400, 422]` validation/BVA, `[401, 403]` auth/BFLA, `[403, 404]` BOLA/IDOR — never `400` for BOLA/RBAC), pair with `assertNoServerInfoLeak(res.data)`, and verify server state unchanged.
- **No silent UI→API fallbacks or tautological matchers**: Never catch a broken UI button and call API to go green; never match push/UI text on generic app names or shared prefixes.
- **Web & SPA discipline (AST-enforced)**: Wait for SPA hydration/landmark before negative `toBeHidden()`; assert `rows.length > 0` before loops, exact `toHaveLength(1)` on ID filters, and ≥1 non-`'—'` format match; zero raw `page.locator/getBy*` in `tests/web/**/*.spec.ts`, zero `xpath=` in Web, zero unscoped `.ant-table-body tbody tr`, wrap post-`setViewportSize` layout reads in `expect.poll(...)`.
- **Dynamic dates & synced docs (`NO_HARDCODED_YEAR_DATES`)**: Compute relative dates dynamically; keep `README.md` tags/roles synced and reserve `@smoke` for fast suites.
- **Search & Filter Invariants (`NO_RECALL_ONLY_SEARCH_ASSERT`, `NO_SECURITY_BYPASS_STATUS_ONLY`, `NO_PROD_SAFE_FUZZ`)**: Assert both Recall and Precision (`every(...)` / `toHaveLength(1)`); when `200` is allowed on SQLi/XSS/wildcard probes, assert `results.length === 0` or literal containment; keep fuzzing strictly `@mutating`; include seeded field-isolation + `401`/RBAC checks.

## 2. Strict PROD, Data & Regex Safety Invariants
- **Runner-level PROD guard**: `config/playwright.config.ts` and `config/wdio.base.conf.ts` enforce `@prod` / block `@mutating` whenever `TEST_ENV=prod`.
- **Cleanup CLI strictness**: Mutating scripts in `scripts/` MUST require explicit `--env=dev|staging` (no ambient `TEST_ENV` fallback), exit non-zero on `prod`, missing `--env`, or unknown CLI flags.
- **Exact-match deletion & reserved account protection**: Never delete via `search.results[0]` or substring tail — require ≥9 normalized digits + exact `===`. Enforce `AQATEST` company allowlist before Django Admin `hardDeleteOrder()` and protect `DS_CONTRACTOR_PHONE` everywhere.
- **Anchor negative lookaheads**: Always anchor `(?!...)` filters with `^` so they cannot match at end-of-string `$`.

## 3. Isolation, `appium:noReset: true` & WDA Resilience
- **UI logout BEFORE backend deletion**: Under `appium:noReset: true`, log out in UI before deleting a contractor; reset session/modal state and restore mutated app settings (e.g. DevTools HTTP Proxy) in `afterEach`.
- **Serial shared OTP slots**: Mutating specs sharing fixed phone slots run serially (`workers: 1` / `fullyParallel: false`) or use `generateSyntheticPhone()` when OTP is unnecessary.
- **Single-threaded WDA**: Zero `Promise.all` against WDA (poll sequentially inside `driver.waitUntil`); wrap `getSize()`/`getLocation()` loops in `try/catch` for stale elements; escape predicates via `this.escapePredicate(...)`; use `this.isDisplayed(sel, timeout)` (never bare `isExisting()`); throw loudly on missing buttons; pass `onHeartbeat` to `holdActiveShift()`.

## 4. API Clients, Auth Cache & Zod Contracts
- **Strict Zod schemas (`NO_ALL_OPTIONAL_ZOD`)**: Require core identity/payload fields (`{}` must fail); strictly validate numeric strings, ISO timestamps, and currency codes.
- **Auth cache & HTTP safety (`NO_RAW_FETCH_WITHOUT_TIMEOUT`)**: Pass cached token as `initialToken` (never read disk cache inside refresh callback); write cache with `{ mode: 0o600 }`; every raw `fetch()` MUST pass `signal: AbortSignal.timeout(30_000)`; never auto-retry `DELETE` on 502/503/504 (restrict to `GET`/`PUT`).
- **Complete secret & PII masking**: Scrub headers, JSON/string/HTML/syslog bodies (`Bearer`, `sessionid`, `csrfmiddlewaretoken`, FCM/APNs tokens, `+380\d{9}`), and URL query params (`token`, `api_key`, `csrfmiddlewaretoken`, `sessionid`).

## 5. Deterministic Tests, Telemetry & Definition of Done
- **Zero ESLint warnings (`0 errors, 0 warnings`)**: Extract env guards and response unwrapping into helpers/API clients to avoid `playwright/no-conditional-in-test`.
- **Diagnostics & time safety**: Record failed steps in `E2eTelemetry.measure()`, attach telemetry inside `finally`/`afterEach` (never swallow teardown errors); normalize `'24:'` → `'00:'` in `Europe/Kyiv` times and guard midnight rollover; quote globs in `README.md` CLI examples for `zsh`.
- **Pre-Completion Gate**: Before claiming implementation complete, run `npm run done -- --spec=<changed *.api|web.spec.ts> --env=dev` and confirm exit `0` with 0 errors/warnings (mobile specs require ≥3× real iPhone runs).
