# Coding Agent Guardrails — Zero-Defect QA Standards (APPDS)

Mandatory rules for every coding agent (`mobile-qa`, `admin-api-qa`, `web-qa`, and main agent) writing or editing tests, Screen Objects, Page Objects, API clients, helpers, or scripts in `APPDS`. These guardrails prevent recurring false-positives, PROD safety bypasses, WDA flakes, and silent failures.

## Test file contents

- Keep `*.spec.ts` focused on imports, suite and test declarations, runner configuration, hooks, and uninitialized state that hooks share with tests. Write scenario steps and assertions inside test callbacks. Parameterized suites can register tests from imported case tables.
- Move helpers, types, classes, fixtures, factories, case tables, constants, and reusable setup or teardown into imported support modules. Put feature-specific support in a dedicated `support/` subfolder, leaving specs and README in the feature root; put shared support in existing layer-specific modules. Avoid declaring helpers inside suite, test, or hook callbacks.
- Register tests at suite scope, never inside another test callback; use `test.step` for nested scenario actions (`NO_NESTED_TEST_DECLARATION`, AP-019).
- Pre-commit enforces `SPEC_TESTS_ONLY` against the Git index. The baseline tracks existing declarations by file and fingerprint. Remove matching entries when extracting legacy code. Keep new code outside the baseline.

## 1. Zero False-Positive Assertions (Contract-Exact Testing)
- **Never gate assertions behind `if`**: NEVER write `if (field) { expect(...); }` or `if (categories.length === 0) return;` — if a required field or array is missing/empty, the test MUST fail, not silently pass.
- **Verify real endpoints & field names before writing negative/BVA tests**: Always cross-check the exact URL path and JSON field names against `shared/api/{ds,dsb,common}/*` or `docs/api/` (e.g. `control_rating`, NOT `rate`; `/v1/users/contractor/otp/request/`, NOT `/v1/users/otp/request/`; `AddTimelog` uses `reason_id` + `duration`, NOT `extra_time`).
- **One fault per negative/BVA case**: Never combine two unrelated invalid fields in one negative payload while asserting only one error key — otherwise the second validation is never exercised.
- **Strict negative status codes**: NEVER use `.toBeLessThan(500)` alone or open `400..499` ranges (they falsely pass on `200 OK` and `404 Not Found`). Assert exact expected client-error sets: `[400, 422]` for validation/BVA, `[401, 403]` for auth/BFLA, `[403, 404]` for BOLA/IDOR (never include `400` in BOLA/RBAC assertions). Always pair negative API responses with `assertNoServerInfoLeak(res.data)` AND verify server state remained unchanged after rejected mutations.
- **Never fake UI success via silent API fallback**: In mobile/E2E tests, NEVER catch a missing/broken UI button and silently call the backend API to make the test pass green. If a UI control is broken, the test MUST fail.
- **No tautological push/UI matching**: Never include generic app names (`"до справи"`, `"towork"`), shared test prefixes (`orderName.slice(0, 12)`), or generic syslog OR-fallbacks in push notification matchers — require a visible notification matching notification-specific unique copy.
- **Wait for SPA hydration before negative web assertions**: Never assert `toBeHidden()` immediately after `domcontentloaded` on an SPA route — wait for the redirect/403 landmark or settled network state first.
- **No vacuous loops or placeholder-only skips**: Before iterating over response/export rows (`for (const row of dataRows)`), ALWAYS assert `dataRows.length > 0`. When filtering by an existing entity ID, assert exact `toHaveLength(1)` + identity match (never `<= 1`). When skipping `'—'` placeholders inside row loops, assert at least one real non-placeholder value matched the format regex.
- **Web Page Object & locator discipline (AST-enforced)**: NEVER put raw `page.locator/getBy*` calls in `tests/web/**/*.spec.ts`, NEVER use `xpath=` in Web code, NEVER use unscoped `page.locator('.ant-table-body tbody tr...')` on multi-table pages, and wrap post-`setViewportSize` layout reads in `expect.poll(...)`.
- **Dynamic date windows & accurate docs**: NEVER hardcode static full-year boundaries (`'2026-01-01'`/`'2026-12-31'`) in specs — compute relative dates dynamically. Keep feature `README.md` tags (`@prod_safe` vs `@mutating`) and role descriptions 100% synced with the actual specs, and apply `@smoke` only to fast smoke tests (not heavy multi-download suites).
- **Search & Filter Testing — Precision + Recall + Bypass + Field Isolation (AST-enforced)**:
  - NEVER assert only `.some(...)` (recall) on search/filter results — ALWAYS assert **Precision** too (`every(...)` matches the query or exact `toHaveLength(1)` on deterministic seeded tokens) so a broken filter returning unfiltered rows fails immediately (`NO_RECALL_ONLY_SEARCH_ASSERT`).
  - NEVER test SQLi, XSS, or LIKE-wildcard (`%`, `_`) probes with only `expect([200, 400]).toContain(status)` — when `200` is allowed, ALWAYS assert `results.length === 0` (for SQLi/XSS) or literal-char containment (for `%`/`_`) so filter bypasses never pass green (`NO_SECURITY_BYPASS_STATUS_ONLY`).
  - Keep SQLi/XSS/wildcard probes strictly in `@mutating` (non-`@prod`) blocks, never inside `@prod_safe` (`NO_PROD_SAFE_FUZZ`).
  - Include deterministic seeded field-isolation tests (`@mutating`) with disjoint tokens per indexed field (e.g., unique title, street, city) + `CleanupRegistry`, AND verify `401` on missing/malformed tokens alongside role-scoped RBAC checks.

## 2. Strict PROD, Data & Regex Safety Invariants
- **Enforce PROD-safety at the test-runner config level**: `config/playwright.config.ts` and `config/wdio.base.conf.ts` MUST enforce `@prod_safe` / block `@mutating` whenever `TEST_ENV=prod` (not only inside `scripts/run-tests.mjs`), so direct `playwright test` / `wdio run` / `npm run test:*` cannot mutate production.
- **Hard-block `prod` & fail fast on unknown CLI flags in cleanup scripts**: Any script in `scripts/` that archives, modifies, or deletes data MUST require an explicit `--env=dev|staging` (NEVER fall back to ambient `process.env.TEST_ENV`), exit non-zero on `prod` or missing env, and exit non-zero on any unrecognized CLI flag (so a typo like `--dryrun` never runs live deletion).
- **Never tag fuzzing/OTP-mutating tests `@prod_safe`**: SQLi, XSS, path-traversal, and live OTP mutation probes MUST be tagged `@mutating`.
- **Exact-match deletion only + company allowlist**: NEVER use `?? search.results[0]` or `.includes(digitsTail)` substring fallback before deleting any entity. Require ≥9 normalized digits and exact full-digit equality (`===`). Before Django Admin physical `hardDeleteOrder()`, verify the company matches an explicit test-company allowlist (`AQATEST`) and the order belongs to that company.
- **Protect `DS_CONTRACTOR_PHONE` universally**: Enforce the reserved-account guard inside `ContractorsApi.deleteByPhoneIfExists()` AND across all cleanup scripts using normalized digits.
- **Anchor negative lookaheads**: Whenever combining negative lookaheads `(?!...)` in Mocha/WDIO grep or regex filters, ALWAYS anchor the pattern with `^` so it cannot match at end-of-string `$`.

## 3. Isolation & `appium:noReset: true` Discipline
- **UI logout BEFORE backend deletion**: Under `appium:noReset: true`, NEVER delete a contractor from the backend while the iOS app is still logged into that account. Log out in UI first (and add best-effort UI logout in `afterEach`).
- **Clean up every mobile test in `afterEach`**: Auth and registration specs MUST reset session/modal state in `afterEach` rather than relying on the next test's `beforeEach`.
- **No parallel collisions on shared OTP slots**: Mutating specs sharing fixed phone slots (`DS_CONTRACTOR_2_PHONE` / `DS_CONTRACTOR_3_PHONE`) MUST run serially (`workers: 1` / `fullyParallel: false`), or use `generateSyntheticPhone()` when OTP login is not required.

## 4. iOS XCUITest / WDA Resilience
- **Zero `Promise.all` against WDA**: iOS XCUITest sessions are single-threaded. Always check element states **sequentially** inside `driver.waitUntil(...)`, short-circuiting on the first match.
- **Stale-element protection on dynamic screens**: Any `for (const el of await $$(...))` loop calling `getSize()` / `getLocation()` on a ticking or transitioning screen MUST wrap per-element reads in `try/catch`.
- **Safe predicates & explicit waits**: Always escape dynamic values with `this.escapePredicate(...)` (never duplicate local escaping functions) and use `this.isDisplayed(selector, timeout)` — never bare `element.isExisting()`.
- **Fail loudly on missing actions**: Screen Object action methods (e.g. `tapCloseSummary()`) MUST throw a descriptive error if no target button is found, rather than silently returning.
- **WDA keep-alive during long waits**: Pass an `onHeartbeat` callback (e.g. `driver.getWindowRect()`) to `holdActiveShift()` so waits exceeding `appium:newCommandTimeout` do not drop the session.

## 5. API Clients, Auth Cache & Zod Contracts
- **Strict Zod schemas**: Every critical API response schema in `shared/api/{ds,dsb,common}/schemas/` MUST require at least its core identity/payload fields — never define an all-optional schema where `{}` passes. Validate numeric strings, ISO timestamps, and currency codes strictly (never `z.string().min(1)` for numbers/currencies).
- **Disk token cache must respect `forceRefresh`**: Pass cached tokens as `initialToken` to `AuthManager` (never read disk cache inside the refresh callback), and write token cache files atomically with `{ mode: 0o600 }`.
- **Mandatory fetch timeouts**: Every raw `fetch()` call (outside `HttpClient`) MUST pass `signal: AbortSignal.timeout(30_000)`.
- **Never auto-retry `DELETE` on 502/503/504**: A server-side delete that succeeded before a gateway error returns `404` on retry; restrict automatic 502/503/504 retries to `GET`/`PUT`.
- **Complete secret & PII masking**: Mask sensitive headers, JSON bodies, string/HTML/syslog bodies (`Bearer`, `sessionid`, `csrfmiddlewaretoken`, FCM/APNs tokens, `+380\d{9}`), AND URL query parameters (`token`, `api_key`, `csrfmiddlewaretoken`, `sessionid`), and never attach raw unmasked credentials or syslog to Allure.

## 6. Deterministic Tests, Telemetry & Zero-Warning Gates
- **Zero ESLint warnings (`0 errors, 0 warnings`)**: Extract env guards (`requireShiftApiEnv()`, `requireDualContractorApiEnv()`) and response unwrapping into helpers/API clients so Playwright specs have zero `playwright/no-conditional-in-test` warnings.
- **Never lose diagnostics on failure**: Record failed steps in `E2eTelemetry.measure()`, attach telemetry/push reports inside `finally` or `afterEach` (NEVER only at the end of the test body), log fallback errors as telemetry warnings instead of empty `catch {}`, and do not silently swallow teardown failures.
- **Restore persistent device/app settings in `afterEach`**: Any mobile/E2E test mutating persistent app settings (e.g. DevTools HTTP Proxy) MUST restore them in `afterEach` under `appium:noReset: true`.
- **Time/midnight safety**: Normalize `'24:'` → `'00:'` when formatting `Europe/Kyiv` times, guard against midnight date rollover for both single- and multi-day schedulers, and keep `plannedEndUtc` synchronized with clamped times.
- **Shell-safe README commands**: Always quote globs in `README.md` CLI examples (e.g. `--spec="tests/.../*.spec.ts"`) so commands work in macOS `zsh`.

## 7. Mandatory Pre-Completion Verification
This gate applies to implementation. Stage 4 code review uses static checks and reports any runtime behavior requiring user verification. Before claiming any implementation change is complete, run the single Definition-of-Done gate and confirm exit code `0` with **0 errors and 0 warnings**:
```bash
npm run done -- --spec=<changed *.api|web.spec.ts> --env=dev
```
It chains `format`, `registry:sync`, `wiki:sync`, `verify` (typecheck, lint, imports, AST audit, registry, wiki, repo-map), `test:infra` when `shared/`/`config/`/`scripts/` changed, and `test:prove` (flake gate + assertion-inversion mutation gate). Mobile specs are reported `NOT PROVEN` until you have run them yourself on the real iPhone (≥3×).
