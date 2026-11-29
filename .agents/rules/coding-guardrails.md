# Coding Agent Guardrails — Zero-Defect QA Standards (APPDS)

Mandatory rules for every coding agent (`mobile-qa`, `admin-api-qa`, and main agent) writing or editing tests, Screen Objects, API clients, helpers, or scripts in `APPDS`. These guardrails prevent recurring false-positives, PROD safety bypasses, WDA flakes, and silent failures.

## 1. Zero False-Positive Assertions (Contract-Exact Testing)
- **Never gate assertions behind `if`**: NEVER write `if (field) { expect(...); }` or `if (categories.length === 0) return;` — if a required field or array is missing/empty, the test MUST fail, not silently pass.
- **Verify real endpoints & field names before writing negative/BVA tests**: Always cross-check the exact URL path and JSON field names against `shared/api/admin/*` or `docs/api/` (e.g. `control_rating`, NOT `rate`; `/v1/users/contractor/otp/request/`, NOT `/v1/users/otp/request/`).
- **Strict negative status codes**: NEVER use `.toBeLessThan(500)` alone (it falsely passes on `200 OK` and `404 Not Found`). Assert exact expected client-error sets: `[400, 422]` for validation/BVA, `[401, 403]` for auth/BFLA, `[403, 404]` for BOLA/IDOR (never include `400` in BOLA assertions). Always pair negative API responses with `assertNoServerInfoLeak(res.data)`.
- **No tautological push/UI matching**: Never include generic app names (`"до справи"`, `"towork"`) or shared prefixes in push notification keyword matchers — match only notification-specific copy.

## 2. Strict PROD, Data & Regex Safety Invariants
- **Hard-block `prod` in every mutating/cleanup script**: Any script in `scripts/` that archives, modifies, or deletes data MUST require an explicit `--env=dev|staging` and exit non-zero on `prod` (or missing env).
- **Exact-match deletion only**: NEVER use `?? search.results[0]` fallback before deleting any entity. Normalize phone digits (`phone.replace(/\D/g, '')`) and require an exact match.
- **Protect `DS_CONTRACTOR_PHONE` universally**: Enforce the reserved-account guard across ALL resolved targets (both configured slots and explicit `--phone` flags) using normalized digits.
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
- **Strict Zod schemas**: Every critical API response schema in `shared/api/schemas/` MUST require at least its core identity/payload fields — never define an all-optional schema where `{}` passes.
- **Disk token cache must respect `forceRefresh`**: Pass cached tokens as `initialToken` to `AuthManager` (never read disk cache inside the refresh callback), and write token cache files with `{ mode: 0o600 }`.
- **Mandatory fetch timeouts**: Every raw `fetch()` call (outside `HttpClient`) MUST pass `signal: AbortSignal.timeout(30_000)`.
- **Complete secret masking**: Mask sensitive headers, bodies, AND URL query parameters (`token`, `api_key`, `csrfmiddlewaretoken`, `sessionid`), and never attach raw unmasked credentials to Allure.

## 6. Deterministic Tests, Telemetry & Zero-Warning Gates
- **Zero ESLint warnings (`0 errors, 0 warnings`)**: Extract env guards (`requireShiftApiEnv()`, `requireDualContractorApiEnv()`) and response unwrapping into helpers/API clients so Playwright specs have zero `playwright/no-conditional-in-test` warnings.
- **Never lose diagnostics on failure**: Record failed steps in `E2eTelemetry.measure()`, log fallback errors as telemetry warnings instead of empty `catch {}`, and ensure cleanup/reports are not silently dropped.
- **Time/midnight safety**: Normalize `'24:'` → `'00:'` when formatting `Europe/Kyiv` times and guard against midnight date rollover in short-shift schedulers.
- **Shell-safe README commands**: Always quote globs in `README.md` CLI examples (e.g. `--spec="tests/.../*.spec.ts"`) so commands work in macOS `zsh`.

## 7. Mandatory Pre-Completion Verification
Before claiming any code change is complete, run and confirm exit code `0` with **0 errors and 0 warnings** for all 6 gates:
```bash
npm run registry:sync && npm run wiki:sync
npm run typecheck && npm run lint && npm run imports:check && npm run registry:check && npm run wiki:check && npm run format:check
```
