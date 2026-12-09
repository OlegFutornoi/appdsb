# DSB Shift Rating — Rate Agreed Shift Without Prior Rating (Redmine #23575) — Zero-Trust Plan

> **Source of Truth:** Redmine [#23575](https://redmine.eco-n-tech.co.uk/issues/23575) (Backend MR `fora-dospravy-back/-/merge_requests/159`, deployed on `dev` only)
> **Plan Mode:** `FULL`
> **Plan Status:** `READY`
> **Evidence:** `evidence: N/A` (direct live `dev` execution: 7/7 passed; `npm run verify` + `npm run test:infra` 14/14 passed)

## Goals & Non-Goals

### Goals

- Verify on `dev` that `POST /v1/users/contact-person/shift-rating/contractor-shift/{id}/rate/` accepts rating an already-`agreed` shift with `control_rating=null` and persists `control_rating`, `control_comment`, `control_name`, and `control_phone` while keeping `status === 'agreed'`.
- Cover the full Big Tech QA API spectrum (`config/qa-test-standards.json`): strict Zod contract validation, positive boundary ratings (`1`, `4` with comment, `5` without comment), blocked pre-work statuses (`applied`, `assigned`) with `"agreed"` removed from error text, double-rating immutability across both `/shift-rating/.../rate/` and `/orders/.../rate/`, scalar/identifier BVA, and OWASP API Top 10 (API1/IDOR, API2/Broken Auth, API3/Mass Assignment, API5/BFLA, API8/Injection).
- Keep all test data hermetic with `CleanupRegistry` and slot leasing (`dsb-contractor-<slot>`).

### Non-Goals (Out of Scope)

- Web UI / Playwright specs for Business Cabinet `/shift-rating` (ticket #23575 is a backend-only fix per MR 159 and user scope).
- Running mutating rating tests against `staging` or `prod` (fix is merged to `development` only).
- Mutating the manual QA reference shift `c1814fa4-668e-462a-82c3-61fd68d392f1` on `dev`.

## Verified Facts (Evidence Ledger)

| Fact / Contract                                                                                                                                                                             | Verification Source / Command                                                           | Status     |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------- | :--------- |
| `POST /v1/users/contact-person/shift-rating/contractor-shift/{id}/rate/` returns `200` on unrated `agreed` shift with `control_rating`, `control_name`, `control_phone`, `status: "agreed"` | Live `dev` probe (`scratch/probe-23575-full.ts`) + `npm run api:lookup -- shift-rating` | `VERIFIED` |
| Repeat rating on already-rated `agreed` shift returns `400` `{"detail":["Rating has already been submitted for this shift."]}` on both `/shift-rating/.../rate/` and `/orders/.../rate/`    | Live `dev` probe (`scratch/probe-23575-full.ts`)                                        | `VERIFIED` |
| Rating in `applied` or `assigned` returns `400` `{"detail":["Shift must be not in auto_assigned, applied, assigned status to rate."]}` (no `"agreed"`)                                      | Live `dev` probe (`scratch/probe-23575-full.ts`)                                        | `VERIFIED` |
| BVA (`0`, `-1`, `6`, `3.5`, `"abc"`, `null`, `{}`) all return `400`; nil UUID returns `404`; malformed UUID returns `400`                                                                   | Live `dev` probe (`scratch/probe-23575-full.ts`)                                        | `VERIFIED` |
| OWASP: no auth -> `401`, invalid JWT -> `401`, contractor JWT -> `403`, mass assignment (`status`, `to_pay`, `control_name`, `control_phone`) ignored/overridden by server                  | Live `dev` probe (`scratch/probe-23575-full.ts`)                                        | `VERIFIED` |
| Existing `tests/api/dsb/shift-lifecycle/rate-agreed-shift.positive.api.spec.ts` (`[DSB-SHIFT-003]`) passes on `dev`                                                                         | `SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec=... --cleanup`     | `VERIFIED` |
| IDs `[DSB-SHIFT-004]`..`[DSB-SHIFT-009]` are unused in `docs/test-registry.json`                                                                                                            | `grep -n "DSB-SHIFT-" docs/test-registry.json`                                          | `VERIFIED` |

## Architectural Trade-offs

- **Option A (Chosen):** Extend `ShiftsApi` (`shared/api/common/shiftsApi.ts`) with typed raw probe methods (`probeShiftRatingRaw`, `rateShiftViaOrdersAsHrRaw`), centralize BVA/security matrices in `shared/helpers/shiftRatingCases.ts`, expand `rate-agreed-shift.positive.api.spec.ts` (`[DSB-SHIFT-003]`..`[DSB-SHIFT-005]`), and add dedicated `rate-agreed-shift.negative.api.spec.ts` (`[DSB-SHIFT-006]`..`[DSB-SHIFT-009]`).
    - _Pros:_ O(1) change cost for new BVA/security payloads, zero raw `HttpClient` URLs in specs, strict positive/negative separation per `config/qa-test-standards.json`.
    - _Cons:_ Each mutating test creates and cleans up a temporary DSB order (~5–7s per test with `SHIFT_WORK_HOLD_SECONDS=2`).
- **Option B (Rejected):** Inline all BVA/security payloads inside a single monolithic spec file.
    - _Why rejected:_ Violates Rule of Three, violates separate positive/negative spec files standard, and couples unrelated failure modes.
- **10x Change-Cost & Negative Constraints:** Adding a new BVA or security case requires editing only `shared/helpers/shiftRatingCases.ts`; DO NOT hardcode repeated payload matrices or raw endpoint URLs inside `*.spec.ts`.

## Tasks & Dependency Graph

### T1: Add typed shift-rating probe helpers and BVA/security data catalog `[parallel]`

- **Files:**
    - Modify: `shared/api/common/shiftsApi.ts`
    - Create: `shared/helpers/shiftRatingCases.ts`
- [x] Add `probeShiftRatingRaw(contractorShiftId, body, options)` and `rateShiftViaOrdersAsHrRaw(contractorShiftId, body)` to `ShiftsApi`.
- [x] Create `shared/helpers/shiftRatingCases.ts` with typed `SHIFT_RATING_BVA_CASES`, `SHIFT_RATING_ID_BVA_CASES`, `SHIFT_RATING_MASS_ASSIGNMENT_OVERRIDES`, `SHIFT_RATING_INJECTION_COMMENT`, and `SHIFT_RATING_ERRORS`.
- [x] Verify via: `npm run typecheck`

### T2: Expand positive agreed-shift rating coverage `[depends: T1]`

- **Files:**
    - Modify: `tests/api/dsb/shift-lifecycle/rate-agreed-shift.positive.api.spec.ts`
- **Test IDs & Tags:** `[DSB-SHIFT-003]`, `[DSB-SHIFT-004]`, `[DSB-SHIFT-005]` `@dsb_api @mutating @regression @positive @orders`
- [x] Enhance `[DSB-SHIFT-003]` to assert `control_name === hrProfile.name`, `control_phone === hrProfile.phone`, and GET persistence after rating `control_rating=4` with comment.
- [x] Add `[DSB-SHIFT-004]` for max boundary rating `5` without `control_comment` + GET persistence.
- [x] Add `[DSB-SHIFT-005]` for min boundary rating `1` with comment + GET persistence.
- [x] Verify via: `SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/rate-agreed-shift.positive.api.spec.ts" --cleanup`

### T3: Author negative, BVA, immutability, and OWASP security spec `[depends: T1]`

- **Files:**
    - Create: `tests/api/dsb/shift-lifecycle/rate-agreed-shift.negative.api.spec.ts`
- **Test IDs & Tags:** `[DSB-SHIFT-006]`, `[DSB-SHIFT-007]`, `[DSB-SHIFT-008]`, `[DSB-SHIFT-009]` `@dsb_api @mutating @regression @negative @boundary @security @orders`
- [x] `[DSB-SHIFT-006]`: Blocked pre-work statuses (`applied`, `assigned`) -> `400`, error text excludes `"agreed"`, `control_rating` remains `null`.
- [x] `[DSB-SHIFT-007]`: Repeat rating immutability on both `/shift-rating/.../rate/` and `/orders/.../rate/` -> `400` (`"Rating has already been submitted for this shift."`), original rating & `agreed` status unchanged on GET.
- [x] `[DSB-SHIFT-008]`: Data-driven `control_rating` BVA (`0`, `-1`, `6`, `3.5`, `"abc"`, `null`, `{}`) -> `400` + `control_rating` stays `null`; identifier BVA (nil UUID -> `404`, malformed UUID -> `400`).
- [x] `[DSB-SHIFT-009]`: OWASP API2 (no auth `401`, invalid JWT `401`), API5 BFLA (contractor JWT `403`), API3 BOPLA/Mass Assignment (spoofed `status`, `to_pay`, `control_name`, `control_phone` ignored) + API8 XSS/SQLi comment safety.
- [x] Verify via: `SHIFT_WORK_HOLD_SECONDS=2 npm run run:tests -- api --env=dev --spec="tests/api/dsb/shift-lifecycle/rate-agreed-shift.negative.api.spec.ts" --cleanup`

### T4: Update README, sync registry/wiki/repo-map, and pass full verification gates `[depends: T2, T3]`

- **Files:**
    - Modify: `tests/api/dsb/shift-lifecycle/README.md`
- [x] Update `tests/api/dsb/shift-lifecycle/README.md` with Run Commands first and `[DSB-SHIFT-003]`..`[DSB-SHIFT-009]` coverage summary.
- [x] Run `npm run registry:sync && npm run wiki:sync && npm run repo:map`.
- [x] Run `npm run verify && npm run test:infra` and confirm 0 errors.

## Review Focus (Top Failure Modes)

1. **Error-message regression (`agreed` still blocked):** `[DSB-SHIFT-006]` explicitly asserts `detail` does NOT mention `agreed` and still blocks `applied`/`assigned`.
2. **Double-rating overwrite:** `[DSB-SHIFT-007]` proves repeat rating fails with `400` on both endpoints and verifies persisted `control_rating` via GET.
3. **Missing `control_name` / `control_phone` attribution:** `[DSB-SHIFT-003]`..`[DSB-SHIFT-005]` assert both fields match the authenticated HR profile on POST response and subsequent GET.
4. **Mass assignment of privileged shift fields:** `[DSB-SHIFT-009]` submits spoofed `status`, `to_pay`, `control_name`, `control_phone` and asserts server ignores them.
5. **Leaked dev test orders or slot contention:** Every test leases `dsb-contractor-${dsbEnv.slot}` and registers `ordersApi.cleanupOrderAsCrm(order.id)` in `CleanupRegistry`.

## Findings & Discovered Weak Spots

- Backend allows `control_rating=4` without `control_comment` (HTTP 200); requiring a comment for ratings 1–4 is enforced on the frontend UI only.
- Existing reference shift `c1814fa4-668e-462a-82c3-61fd68d392f1` on `dev` was preserved untouched (`status=agreed`, `control_rating=null`) for manual inspection.
