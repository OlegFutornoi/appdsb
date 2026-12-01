# ADR-002: API-First Seeding, `CleanupRegistry` Teardown & PROD Safety

- **Status:** Accepted
- **Context:** Driving Admin Web UI to set up preconditions for mobile/E2E tests is slow and flaky, and leaked test data or accidental `@mutating` runs on `prod` corrupt real environments.

## Decision

1. Seed and verify backend state via typed `shared/api/admin/*` clients (use `AdminWebSession` only when testing Web UI behavior itself).
2. Register every created entity in `CleanupRegistry` and clean up in `afterEach`.
3. Enforce `@prod_safe` / `@mutating` isolation at the test-runner config level (`config/playwright.config.ts`, `config/wdio.base.conf.ts`).

## Negative Constraints (What NOT to Do)

- DO NOT hardcode environment URLs, Bundle IDs, phone numbers, or credentials in specs (always use `getEnv()` / `requireMobileEnv()`).
- DO NOT tag fuzzing, OTP mutation, or write probes as `@prod_safe`.
- DO NOT delete entities via substring/first-result fallback (`results[0]`); require exact match and company allowlist.

## Mechanical Enforcement

- `npm run test:infra` (`tests/api/infra/guardrails.positive.api.spec.ts`)
- `npm run registry:check` (3-axis tag validation)
