# APPDS Code Review & Remediation Plan

Date: 2026-11-30 · Scope: Existing tests (38 specs), Screen/Page Objects, Zod schemas, API clients, helpers, configs, scripts, and agent guardrails.

## Stage 0 — Agent Guardrails (Prevent Recurrence)

- [x] Update `.agents/rules/coding-guardrails.md` with explicit anti-patterns caught by review: no silent UI→API fallbacks, no `testInfo.attach` outside `finally`/`afterEach`, no all-optional Zod schemas, mandatory contract check before writing negative/BVA payloads, one fault per negative payload, fail-fast CLI flags, runner-level PROD guard invariant, no `DELETE` auto-retry on 502/503/504, and strict PII/syslog scrubbing.

## Stage 1 — PROD Safety, Data-Deletion Safety & Uncommitted Bug Fixes (Critical #1–3)

- [x] Enforce PROD-safety (`@prod_safe` only, block `@mutating` unless `ALLOW_PROD_MUTATIONS=true`) directly in `config/playwright.config.ts` and `config/wdio.base.conf.ts` (`beforeTest` runtime guard); forward `ALLOW_PROD_MUTATIONS=true` from `scripts/run-tests.mjs`.
- [x] Harden `ContractorsApi.deleteByPhoneIfExists()` (`shared/api/admin/contractorsApi.ts`): block `DS_CONTRACTOR_PHONE`, require ≥9 digits and exact normalized equality (no `.includes()` wildcard match). Use `deleteContractor(c.contractorId)` in `scripts/cleanup-test-data.ts` and skip `DS_CONTRACTOR_PHONE` cleanup in `[API-REG-006]`.
- [x] Harden `scripts/cleanup-test-data.ts` and `shared/api/admin/djangoAdminApi.ts`: require test-company allowlist (`/AQATEST/i`), fix expired-session handling (`redirect: 'manual'` + check `Location` not `/login/`), add `AbortSignal.timeout(30_000)` to raw `fetch()`.
- [x] Harden CLI scripts: remove `process.env.TEST_ENV` fallback in `scripts/cleanup-test-orders.ts`, prune 404 stale IDs, fail fast on unknown CLI flags in `cleanup-test-data.ts`, `cleanup-test-orders.ts`, and `scripts/run-tests.mjs`, allow CI runs without `.env.<env>` on disk, and log `DSB_ADMIN_API_URL` for DSB runs.
- [x] Remove `@prod_safe` from fuzzing/OTP-mutating `tests/api/billing/billing.negative.api.spec.ts` (tagged `@mutating`, HR uses `createHrAuthManager`, tightened negative pagination assertion).
- [x] Fix 4 bugs in uncommitted Phase 1–2 files: `config/playwright.config.ts` JSON report path (`../test-results/report.json`), `slotLease.ts` & `orderTracker.ts` TOCTOU stale-lock reclaim & timeout throw, `httpClient.ts` exclude `DELETE` from 502/503/504 auto-retry, and `apiTest.ts` unused `request` + `Promise.allSettled` lease release.

## Stage 2 — False-Positive API/Web Tests & Zod Contracts (Critical #4–5, #9–10)

- [x] Fix `[API-SHIFT-011]` (`shift-transit.negative.api.spec.ts`): replace invented `extra_time` with real OpenAPI `AddTimelog` contract (`reason_id` + invalid `duration`/`start_time`/`end_time`) and attach telemetry in `finally`.
- [x] Fix `[API-SHIFT-009]` (`assignment.negative.api.spec.ts`): use valid withdraw reason string, remove `404`, add `assertNoServerInfoLeak`, assert shift stays `assigned`, and attach telemetry in `finally`.
- [x] Fix `config/shiftTestConfig.ts` midnight rollover (`daysCount > 1`, `>23:45`, `plannedEndUtc` sync) and `[DSB-SHIFT-002]` (`completeNowIso >= eccStartedAt`, non-null `to_pay` check, call `auditFinalShift`).
- [x] Align `[DSB-SHIFT-001]` & `[DSB-SHIFT-002]` `new_time` / `expectedToPay` with actual planned shift duration (±20% rule safe after 20:00 clamp).
- [x] Fix `PartnerPermitsApi.waitForPermit`: filter `{ status: 'new', limit: 100 }`, match strictly on `order_id` / `contractor_shift_id` (no stale permit match).
- [x] Eliminate `.toBeLessThan(500)` and `400` in BOLA/RBAC across `apply-concurrency`, `assignment`, `moderation`, `order-creation`, `billing.negative`, `registration-security`; add `assertNoServerInfoLeak` and `finally` telemetry; clean OTP-bypass + `checkPhone` persistence check in `[API-SEC-004]`.
- [x] Remove `categories === undefined` silent skip in `contractor-registration.positive.api.spec.ts` (assert persisted categories unconditionally).
- [ ] Optional future cleanup: replace `startOffsetMinutes: 0` in `[API-SHIFT-008]` and split monolithic negative specs (`[API-SHIFT-002]`, `[API-SHIFT-010]`, `[API-SHIFT-012]`).
- [x] Remove silent `if`-gated assertions in `shared/helpers/billingAssertions.ts`; fix `[DSBCRM-BILLING-004]` SPA race condition (`networkidle` + `[401, 403]`), web-first `not.toContainText`, and `GET`-filtered `waitForResponse` in `tests/web/crm/pages/BillingPage.ts`.
- [x] Tighten all-optional / weak Zod schemas (`billingRequisitesSchema`, `analyticsRejectedItemSchema`, `partnerPermitShiftSchema`, `numericStringOrNumberSchema`, `price_currency`) and fix `BillingApi.getFirstSnapshotId` to delegate to `listSnapshots()`.

## Stage 3 — Mobile / E2E Isolation, False Positives & Secret Leaks (Critical #6–8)

- [x] Fix `[E2E-PUSH-002]` (`milestonePushDiagnostics.ts`): require `matchedControlPush !== null` (syslog = scrubbed diagnostic evidence only) and match unique order suffix instead of `.slice(0, 12)`.
- [x] Fix `iosPushHelper.ts`: pass `bundleId` to `closeIosNotificationCenter`, add `try/catch` around `$$` reads, and restrict `XCUIElementTypeCell` fallback to Notification Center mode.
- [x] Harden `proxymanCapture.ts`: skip in-flight `status: 0` entries and sanitize `entry.request.url` via `sanitizeUrlForLog`.
- [x] Fix Screen Object & smoke bugs: exclude DevTools button zone in `ActiveShiftScreen.tapStopShift()`, add `try/catch` in `HomeScreen.ts:208-213`, remove bare `isExisting()` in `AppRatingSheetScreen.ts:131`, verify `getAppState(bundleId) === 4` in DS/DSB `app-launch.spec.ts`.
- [x] Add shared `ensureDsLoggedOutInUi(bundleId)` helper and call it BEFORE backend contractor deletion in `appRatingFlow.ts`, `full-shift-flow.positive.e2e.spec.ts`, and `contractor-registration.*.spec.ts`.
- [x] Wire `DevToolsScreen.disableProxy()` into `afterEach` of all 4 `tests/e2e/analytics/*.spec.ts` specs (prevents persistent proxy leakage under `appium:noReset: true`).
- [ ] Optional future cleanup: configure proxy before fresh-install onboarding in `[E2E-ANALYTICS-002]` if supported by iOS Wi-Fi profile.
- [x] Remove silent UI→API fallbacks in `appRatingFlow.ts` and `full-shift-flow.positive.e2e.spec.ts` (throw on missing "Відправити на перевірку" button).

## Stage 4 — Clients, Tooling, Lint & Verification

- [x] Harden `AuthManager` (race-free `clear()` generation counter), `HttpClient` (`maskSensitive` for string bodies), `E2eTelemetry.auditFinalShift` (`null`/`""` `to_pay`), and `pdfReader.ts` (UUID temp, `0o600`, 15s timeout, digit-bounded `formatUahRegex`).
- [x] Fix `scripts/dump-screen.ts` (sequential WDA calls instead of `Promise.all`) and `scripts/sync-api-kb.mjs` (`AbortSignal.timeout(30_000)`).
- [x] Harden `eslint.config.mjs` (block `@ds/* ↔ @dsb/*` cross-imports, add `scripts/**/*.ts` to WDIO rules) and `.husky/pre-commit` (`npm run format:check`).
- [x] Harden `config/env.ts` (`TEST_ENV` lowercase, empty-string coercion, strict `DSB_CONTRACTOR_SLOT` validation) and `ShiftsApi.listMyShiftsForOrder` (`orders` + `limit: 50` query filter).
- [x] Enable ESLint for `**/*.mjs` scripts in `eslint.config.mjs` and route DSB API (`billing`, `dsb-shift-lifecycle`) + DSB CRM Web (`billing`) into `wiki/dsb/` in `scripts/generate-wiki.mjs`.
- [ ] Optional future refactor: TS AST parser for `generate-test-registry.mjs` and decompose `milestonePushDiagnostics.ts` / `appRatingFlow.ts`.
- [x] Run full verification gates: `npm run registry:sync && npm run wiki:sync && npm run verify`.
