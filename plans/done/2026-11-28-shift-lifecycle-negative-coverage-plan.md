# Shift Lifecycle — Negative & Gap-Hunting Coverage Plan (API-First)

> **Source of Truth:** Persistent context & progress tracker. Mark each step `[x]` immediately after verification; record every discovered backend hole/bug in Section 4.

- **Status:** `DONE — All 12 Negative/Security Tests Implemented & Executed on dev (5 Real Backend Holes Found)`
- **Created:** `2026-11-28` | **Env:** `dev` (`@ds_api @regression @negative @mutating @orders`)
- **Goal:** Systematically attack every stage of the positive shift lifecycle (**HR → CRM → Contractor → HR**) via fast API negative, concurrency, FSM, billing, and security tests to surface real backend holes, broken transitions, duplicate creation bugs, and notification mismatches.

---

## 1. Execution Summary (`[API-SHIFT-002..013]`)

- **Passed (Backend Solid — 7/12):** `[API-SHIFT-002]` (unmoderated apply, sequential duplicate, FSM guards, contractor RBAC), `[API-SHIFT-005]` (HR self-activate 403, invalid enum, paused order apply), `[API-SHIFT-007]` (capacity overflow 400), `[API-SHIFT-008]` (past shift apply 400), `[API-SHIFT-009]` (withdraw after assign 400, refuse while working 400), `[API-SHIFT-011]` (`add-time` BVA 400), `[API-SHIFT-013]` (cross-contractor BOLA `GET`/`start`/`withdraw` all `403`).
- **Failed — Real Backend Holes Exposed (5/12):** `[API-SHIFT-003]`, `[API-SHIFT-004]`, `[API-SHIFT-006]`, `[API-SHIFT-010]`, `[API-SHIFT-012]`.

---

## 2. Execution Checklist

### Phase 1: Order Creation & Moderation Negatives (`[API-SHIFT-003..005]`)

- [x] **1.1** Implement `tests/api/shift-lifecycle/order-creation.negative.api.spec.ts` (`[API-SHIFT-003]`, `[API-SHIFT-004]`).
- [x] **1.2** Implement `tests/api/shift-lifecycle/moderation.negative.api.spec.ts` (`[API-SHIFT-005]`).
- [x] **1.3** Run on `dev` and record backend holes in Section 4.

### Phase 2: Concurrency, Capacity Overflow & Past-Shift Negatives (`[API-SHIFT-006..008]`)

- [x] **2.1** Implement `tests/api/shift-lifecycle/apply-concurrency.negative.api.spec.ts` (`[API-SHIFT-006..008]`).
- [x] **2.2** Run on `dev` and record race/overflow results in Section 4.

### Phase 3: Assignment, Shift Transit & Billing Abuse Negatives (`[API-SHIFT-009..011]`)

- [x] **3.1** Implement `tests/api/shift-lifecycle/assignment.negative.api.spec.ts` (`[API-SHIFT-009]`).
- [x] **3.2** Implement `tests/api/shift-lifecycle/shift-transit.negative.api.spec.ts` (`[API-SHIFT-010]`, `[API-SHIFT-011]`).
- [x] **3.3** Run on `dev` and record FSM/time-abuse results in Section 4.

### Phase 4: Confirmation Immutability, BOLA/IDOR & Rating BVA (`[API-SHIFT-012..013]`)

- [x] **4.1** Implement `tests/api/shift-lifecycle/confirmation-security.negative.api.spec.ts` (`[API-SHIFT-012]`, `[API-SHIFT-013]`).
- [x] **4.2** Run on `dev` and record security/immutability results in Section 4.

### Phase 5: Docs, Split Wiki (`wiki/ds/` & `wiki/dsb/`) & Verification

- [x] **5.1** Split `scripts/generate-wiki.mjs` into `wiki/ds/` and `wiki/dsb/` (+ `wiki/README.md`).
- [x] **5.2** Update `tests/api/shift-lifecycle/README.md` and run `npm run registry:sync && npm run wiki:sync && npm run wiki:check && npm run imports:check && npm run lint && npm run typecheck`.
- [x] **5.3** Move plan to `plans/done/`.

---

## 4. Discovered Backend Holes / Bugs (Live on `dev`, 2026-11-28)

1. **[CRITICAL / SECURITY — IDOR] `[API-SHIFT-004]` Cross-Company Order Creation:**
    - `POST /v1/orders/external/` with HR JWT from Company A and foreign `client` UUID (`8ec92b27-920c-4abd-b7cf-a27aa494921b`) returned **`HTTP 201 Created`**. Backend does not enforce that `client == request.user.company_id`.
2. **[CRITICAL / CONCURRENCY] `[API-SHIFT-006]` Concurrent Duplicate Apply Race Condition:**
    - Two simultaneous `POST /v1/orders/contractor/shifts/apply/` calls (`Promise.all`) both returned **`HTTP 200`** and created **2 duplicate `ContractorShift` rows** for the same contractor + shift. Missing DB unique constraint / `select_for_update` lock.
3. **[HIGH / 500 CRASH] `[API-SHIFT-003]` Server Crash on Empty `order_time`:**
    - `POST /v1/orders/external/` with `order_time: []` crashed with **`HTTP 500 Internal Server Error`** instead of `400`.
4. **[HIGH / VALIDATION] `[API-SHIFT-003]` Invalid Order Creation Payloads Accepted (`HTTP 201`):**
    - `past_shift_date_2020` (`2020-01-10`) → **`201`**
    - `negative_hourly_rate` (`"-50"`) → **`201`**
    - `non_leaf_category_level0` (root category group UUID) → **`201`**
5. **[MEDIUM / FSM & VALIDATION] `[API-SHIFT-010]` & `[API-SHIFT-012]`:**
    - `POST /v1/orders/contractor/shifts/{id}/transit/` (`trigger: "start"`) on an already `working` shift returned **`HTTP 200`** instead of `400`.
    - `POST /v1/users/contact-person/orders/contractor-shift/{id}/rate/` with `rate: 6` returned **`HTTP 404`** while `rate: -1` returned `400`.
