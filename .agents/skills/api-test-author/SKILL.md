---
name: api-test-author
description: Author typed API controllers, Zod response contracts, and positive/negative API tests for the Manager Admin Cabinet (shared/api/ and admin/specs/*.api.spec.ts).
---

# API Test Author Workflow (Manager Admin Cabinet)

Use this skill whenever building or updating backend API clients, Manager Cabinet helpers for mobile E2E tests, or standalone API specs.

## 1. Architecture & Location
- **API Knowledge Base**: ALWAYS check `docs/api/ds-api-overview.md`, `docs/api/ds-api-key-contracts.md`, or run `npm run api:lookup -- <keyword>` before writing any endpoint call — never guess paths or request payloads!
- **Controllers**: `shared/api/admin/<domain>Api.ts` — reusable by `DS/`, `DSB/`, `e2e/`, and `admin/`.
- **HTTP Client & Auth**: always build on `HttpClient` (`@shared/api/httpClient.js`) and `AuthManager` (`@shared/api/authManager.js`).
- **Standalone API Tests**: `admin/specs/<domain>.api.spec.ts` (executed via `npm run test:admin:api`).

## 2. Best Practices (Strict)
1. **Zod Contracts**: validate critical response payloads with `zod` schemas so silent backend contract regressions fail immediately.
2. **Allure Observability**: log HTTP method, URL, status, duration, and masked payloads (`maskSensitive`) into Allure on failures or via `onLog`.
3. **Never Hardcode Secrets**: read `ADMIN_API_URL`, `CRM_AGENT_EMAIL`, `CRM_AGENT_PASSWORD`, `HR_PHONE`, etc. exclusively via `getEnv()` from `config/env.js`.
4. **Cleanup Guarantee**: every entity created during a test MUST be registered in `CleanupRegistry` and torn down in `afterEach`.
5. **Async Sync**: when asserting backend state after a mobile UI action, use `pollUntil()` from `@shared/helpers/polling.js` — never fixed `setTimeout` sleeps.
6. **Coverage**: for standalone API endpoints, cover happy path (`200/201`) plus key negative cases (`400/422` validation, `401/403` auth, `404` missing resource).

## 3. Verification
Run `npm run lint && npm run typecheck && npm run test:admin:api` before finishing.
