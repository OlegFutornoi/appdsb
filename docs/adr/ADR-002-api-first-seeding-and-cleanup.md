# ADR-002: API-First Seeding, `CleanupRegistry` Teardown & PROD Safety

- **Status:** Accepted
- **Context:** Driving Admin Web UI to set up preconditions for mobile/E2E tests is slow and flaky, and leaked test data or accidental `@mutating` runs on `prod` corrupt real environments.

## Decision

1. **Hybrid API + UI Pattern (Test Pyramid / Playwright / Cypress Best Practice):**
    - Execute all non-core prerequisite steps (data seeding, company/order creation, contractor registration, status setup) and teardown via typed `shared/api/{ds,dsb,common}/*` clients instead of slow, flaky UI clicks.
    - Drive the browser UI (`tests/web/`) ONLY for the specific visual screens, user-facing indicators, and interactive actions under test.
    - Verify UI mutations with both DOM/network assertions and backend API persistence checks.
2. Register every created entity in `CleanupRegistry` and clean up in `afterEach` / `finally`.
3. Enforce `@prod_safe` / `@mutating` isolation at the test-runner config level (`config/playwright.config.ts`, `config/wdio.base.conf.ts`).

## Negative Constraints (What NOT to Do)

- DO NOT hardcode environment URLs, Bundle IDs, phone numbers, or credentials in specs (always use `getEnv()` / `requireMobileEnv()`).
- DO NOT tag fuzzing, OTP mutation, or write probes as `@prod_safe`.
- DO NOT delete entities via substring/first-result fallback (`results[0]`); require exact match and company allowlist.

## Mechanical Enforcement

- `npm run test:infra` (`tests/api/infra/guardrails.positive.api.spec.ts`)
- `npm run registry:check` (3-axis tag validation)
