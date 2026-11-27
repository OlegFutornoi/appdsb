---
name: api-test-author
description: Author typed API controllers, strict Zod v4 response contracts, positive/negative/boundary API tests, and OWASP API security tests for the Manager Admin Cabinet and Towork backend.
---

# API Test Author Workflow (Manager Admin & Towork API)

Use this skill whenever building or updating backend API clients, contract schemas, Manager Cabinet helpers for mobile E2E tests, or standalone API & security specs.

## 1. Architecture & Location
- **API Knowledge Base**: ALWAYS check `docs/api/ds-api-overview.md`, `docs/api/ds-api-key-contracts.md`, or run `npm run api:lookup -- <keyword>` before writing any endpoint call — never guess paths or request payloads!
- **Zod Schemas**: `shared/api/schemas/<domain>.schema.ts` using `assertSchema()` (Zod v4 `z.looseObject(...)`).
- **Controllers**: `shared/api/admin/<domain>Api.ts` — reusable by `DS/`, `DSB/`, `e2e/`, and `admin/`.
- **HTTP Client & Auth**: always build on `HttpClient` (`@shared/api/httpClient.js`) and `AuthManager` (`@shared/api/authManager.js`).
- **Standalone API & Security Tests**: `admin/specs/<feature>/<name>.api.spec.ts` (executed via `npm run test:admin:api`).

## 2. Mandatory Test Design Standards (Never Shallow Happy-Path Only)
For every endpoint / feature, cover ALL four dimensions:
1. **Positive + Strict Contract Validation**: verify HTTP status, exact business fields (what we sent matches what backend persisted/returned), and validate the full response shape with `assertSchema(...)`.
2. **Negative & Boundary Value Analysis (BVA)**: use `shared/helpers/testDataGenerators.ts` for empty, missing required fields, too-short/too-long boundaries, malformed formats, non-existent IDs (`404`), invalid credentials (`400/401`).
3. **OWASP API Security Probes** (load `.agents/skills/api-security-testing/SKILL.md` for deeper audits):
   - Unauthenticated access to protected endpoints MUST return `401`.
   - **BFLA (Cross-role authorization)**: lower-privilege role (e.g. Contractor) MUST get `403/401` on CRM/Admin/Supervisor endpoints.
   - **BOLA / IDOR**: User A MUST NOT read/modify User B's resources.
   - **Fuzzing & Info Disclosure**: SQLi/XSS/oversized/null-byte inputs MUST return `4xx` (never `500`) and pass `assertNoServerInfoLeak(res.data)`.
4. **Cleanup & Async Sync**: register every created entity in `CleanupRegistry` (`afterEach`) and use `pollUntil()` for async backend state changes.

## 3. Verification
Run `npm run registry:sync && npm run lint && npm run typecheck && npm run registry:check && npm run test:admin:api` before finishing.
