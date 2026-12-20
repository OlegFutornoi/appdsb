---
name: zero-trust-planning
description: Evidence-first, scale-adaptive pre-plan grounding, adversarial interrogation, and mechanical plan verification before writing code. Use for new features, Redmine issues, multi-file tasks, or whenever requirements have ambiguity or risk of hallucinated endpoints, selectors, or scope drift.
---

# Zero-Trust Planning (APPDS)

A standalone planning discipline combining **Spec-Driven Development (GitHub Spec Kit / AWS Kiro)**, **Scale-Adaptive Triage (BMAD)**, **Google Design Doc (`Non-Goals` + Trade-offs)**, **Pre-Plan Interrogation (`grill-me`)**, and **Mechanical Verification** — so no plan is ever trusted blindly.

> **Core Rule:** Never assume an endpoint, field name, file path, selector, test ID, or business rule exists just because a ticket or prompt mentions it. **Verify first, record the evidence, or explicitly mark it `[UNVERIFIED]`.**

---

## Phase 1: Scale-Adaptive Triage (Pick Mode First)

Before doing heavy ceremony, classify the task into one of two tracks:

| Mode | When to Use | Required Depth |
| :--- | :--- | :--- |
| **`LITE`** | User prompt starts with **`feat`** AND ALL 5 quantitative conditions hold: **(L1)** `<= 4` TC, **(L2)** single test layer & single target spec file, **(L3)** no High-risk / cross-system security or multi-actor flow, **(L4)** all contracts & selectors already verified, **(L5)** setup/cleanup helpers already exist | Grounding check + short `plans/active/task-<id>/plan.md` (`Goals`, `Non-Goals`, `Verified Facts`, 3–5 `- [ ]` tasks) + `verify-plan.mjs` + direct execution & `npm run verify` |
| **`FULL`** | User prompt starts with **`task`** (100% mandatory!), OR Redmine issue URL, OR any `L1..L5` condition fails (5+ TC, multi-layer, new endpoint/fixture, ambiguous contract) | All 6 phases below (including Big Tech Dataset Architecture & 3-Stage Sequence) + mandatory `run_workflow` via `scripts/qa-orchestrator.py` |

<escalation_triggers>
**Mandatory `LITE -> FULL` Auto-Escalation:** Stop and escalate the plan to `FULL` (never downgrade `FULL -> LITE`) if at any point during planning or execution:
- Total test cases exceed 4 (`verify-plan.mjs` enforces `LITE_SCOPE_EXCEEDED`),
- A second test layer or second spec file becomes necessary,
- An unverified contract/endpoint surfaces that cannot be resolved immediately, or
- The executing agent hits `>= 2` blocking gaps missing from the plan.
</escalation_triggers>

---

## Phase 2: Zero-Trust Evidence Grounding (No Blind Trust)

Verify every claim against ground truth BEFORE proposing a plan. Record every verified item in the plan's **Verified Facts (Evidence Ledger)** table.

0. **Deep Ticket, Comments & Companion-Issue Mining (Mandatory for Tracker Tasks):**
   - Read the primary ticket **in full**: description, **all comments/journals chronologically** (latest confirmed comment/decision supersedes stale initial description), attachments/screenshots, and checklists.
   - Follow **every companion/related issue (`#<id>`, URLs, paired BE/FE/Mobile tickets, subtasks, MR notes, Figma links)** mentioned anywhere in the description or comments.
   - **Reconcile Contradictions:** Actively cross-check description vs latest journals vs companion BE/FE tickets vs Figma vs OpenAPI/code; note superseded rules in `Verified Facts` so outdated behavior is never treated as the oracle, and put unresolved contradictions into `Open Questions & Blockers` (`Blocker: yes`).
   - **Explicit Missing-Info & No-Access Reporting:** If any referenced ticket, attachment, Figma frame/comment, MR, endpoint, or role/env credential is missing or inaccessible, **never guess or silently skip** — log it in `Open Questions & Blockers` (`Blocker: yes`, affected `R/TC`, required access/info) and flag it explicitly to the user when presenting the plan.
1. **Backend Endpoints & Schemas:**
   - Run `npm run api:lookup -- <keyword>` (and `npm run api:sync -- --refresh` if Swagger cache is stale).
   - Never guess HTTP methods, query params, status codes, or response field names.
2. **Existing Codebase & Architecture:**
   - Verify exact file paths (`shared/api/`, `shared/helpers/`, `screens/`, `pages/`, `tests/`) with `read_file` or search.
   - Check existing Screen/Page Objects and API controllers so you reuse them instead of duplicating.
3. **Test IDs & Registry Collisions:**
   - Check `docs/test-registry.json` to ensure proposed `[PREFIX-FEATURE-NNN]` IDs do not collide with existing tests.
4. **UI Selectors & Live Behavior:**
   - Web (CRM/HR): inspect live DOM/network via `playwright` MCP.
   - Mobile iOS (DS/DSB): inspect live hierarchy via `npm run dump:ds` or `npm run dump:dsb`.
   - Never invent selectors from memory.
5. **External Libraries / APIs:**
   - Use `context7` MCP (`resolve-library-id` → `query-docs`) for library syntax/options.
6. **Explicit Uncertainty Labeling:**
   - Any fact you could NOT verify MUST be tagged:
     - `[UNVERIFIED — BLOCKS EXECUTION]` (must be resolved before starting Stage 2), or
     - `[ASSUMPTION — NEEDS CONFIRMATION]` (must be confirmed by the user in Phase 3).

---

## Phase 3: Big Tech Dataset Architecture & Precondition Analysis (Mandatory Before Tasks)

> **Why this is Priority #1:** Shallow plans assume "1 contractor + 1 order" and fail in execution with empty lists, cross-test contamination, missing edge states, or untestable permissions. Before designing implementation tasks, derive the **complete dataset** directly from your Requirements Checklist (`R1..Rn`) by answering these 5 Big Tech questions:

1. **Multi-Actor & Multi-Role Topology (Think Beyond 1 User):**
   - Which distinct actors/roles are required to prove the feature end-to-end AND prove access boundaries?
   - Consider: Guest, Fresh/New Contractor, Verified Contractor, Blocked/Inactive Contractor, **Actor A vs Actor B** (for BOLA/IDOR, shift competition, capacity limits, visibility isolation), **Company A HR vs Company B HR** (cross-tenant isolation), CRM Manager/Agent, Supervisor.
2. **Entity Graph & Precondition States:**
   - What interconnected entities must exist *before* tests run, and in what exact states?
   - Map every relationship: Company → Location → Order (`active`, `paused`, `cancelled`, `archived`, `draft`) → Shifts (`today`, `day+2`, `weekend`, `night_shift`, `far_future`, `spots_count=1` vs `5`) → Tags/Attributes (`no_experience`, `city`, `category`, `tariff`) → Contractor Assignments / Permits / Billing Snapshots / Security Checks.
3. **Inclusion + Exclusion (Decoy) + Boundary/Empty Triplet:**
   - **Inclusion Set (Recall):** Deterministic records guaranteeing non-empty matches for EVERY single filter, state, and multi-filter combination.
   - **Exclusion / Decoy Set (Precision):** Records sharing partial attributes (e.g., same unique search token or date, but different status/tag/company) to prove strict precision and zero cross-contamination.
   - **Boundary / Empty Set:** Explicit 0-result condition (e.g., far-future date, non-matching token), capacity-full condition, pagination boundary (`limit` / `offset`).
4. **Requirement-to-Dataset Traceability (`R -> D -> T`):**
   - Assign every dataset unit a unique ID (`D1`, `D2`, `D3`, ...) and map every requirement `R1..Rn` to ALL exact Dataset IDs AND ALL covering Test IDs (including positive boundary tests). If a requirement has no dataset backing it, your analysis is incomplete.
   - **Per-Test Baseline Isolation:** When multiple tests create active/dedup/matching baselines, each test MUST use a **per-test unique correlation token (`testId`) + pinned schedule** with guaranteed `finally` cleanup so Test A's baseline can never cross-match Test B.
5. **Strict 3-Stage Execution Sequence (Mandatory Order):**
   - **Stage A — Dataset Definition & Data Builders/Factories:** Define typed payload builders, seed catalogs, or API helper methods that construct `D1..Dk` with run-scoped unique tokens (portable across `dev`/`staging`/`prod`).
   - **Stage B — API-Level Initial Setup & Precondition Seeding (`beforeAll` / `beforeEach`):** Execute fast API preparation *first* — clean slate (`deleteByPhoneIfExists` / cleanup), create/configure actors (users, roles, company flags), seed interconnected entities (`D1..Dk`) in dependency order, and register EVERY created resource in `CleanupRegistry`.
   - **Stage C — Test Execution, Dual Verification & Teardown:** Execute targeted API/Web/Mobile/E2E tests strictly against the prepared dataset (never clicking through unrelated UI creation/registration wizards), use `pollUntil()` for any potentially async backend side effect (auto-activation, Celery/signals, webhooks), assert UI + persisted backend state, and run guaranteed `CleanupRegistry` teardown in `afterEach`/`finally`.

---

## Phase 4: Adversarial Interrogation & Scalability Check (Before Locking the Plan)

Stress-test both the requirements and the architecture (inspired by *Amazon Working Backwards*, *Google Design Docs*, and *grill-me*):

1. **Find Contradictions, Symmetry Gaps & Unverified Bounds:** Compare Redmine description, comments, OpenAPI schema, and existing code. Explicitly check:
   - **POST + PATCH Symmetry:** Are stripping, required-field, idempotent re-send, and `A -> B -> A` round-trip rules covered on BOTH `POST` and `PATCH`?
   - **Comparison Symmetry:** Do dedup/auto-activation/filter diffs cover **mirror directions** (`false -> true` AND `true -> false`) and **`null` vs non-null**?
   - **OpenAPI vs Business BVA:** Separate schema-guaranteed invalid inputs from unverified business bounds (`0`, negative, precision when Swagger lacks `minimum`/`max_digits`) and define explicit assertion/finding rules for secondary endpoints (e.g. `clone` — never vague "probes").
2. **Architecture & Scalability Check (Anti-Hardcoding):**
   - **Rule of Three (Data-Driven First):** If the task involves **3+ similar entities** (analytics events, roles, permission matrices, statuses, validation/BVA rows), **DO NOT** hardcode them inline inside `*.spec.ts`. Define a typed **Single Source of Truth** (catalog/registry/schema) and drive tests declaratively from it.
   - **10x Change-Cost Test:** Ask *"What changes if we add the 101st event or update a field across 30 cases?"* Target **O(1) change cost** (1 place to edit, tests pick it up automatically).
   - **2+ Options Before Code (`FULL` mode):** Compare at least 2 concrete architectural options with pros/cons and explicit **Negative Constraints** (what NOT to hardcode/duplicate).
3. **Top 5 Failure Modes (`Review Focus`):** List the 5 most likely ways this feature, dataset, or test suite could fail or give false positives (e.g., wrong role/BOLA, insufficient/shared mutable dataset causing empty filters or state leakage, boundary inputs, leaked test data without `CleanupRegistry`, hardcoded env values breaking `staging`/`prod`, async race conditions).
4. **Anti-False-Green & Safety Pre-Flight (Mandatory):**
   - **Cleanup vs New Guards:** If the feature blocks `delete`/`cancel`/`archive`, specify exact teardown (`DjangoAdminApi.hardDeleteOrder` vs API fallback) and verify `deleteContractor` on worked entities.
   - **Non-Vacuous Signals:** Never test missing-dependency resilience (e.g. no push device) on a status that already suppresses the signal; pair it with a positive trigger.
   - **Sentinel-Gated Async Absence:** Assert "0 notifications/events" ONLY after a positive sentinel arrives on a control actor, use a stabilization window for dedup (`=== 1`), and scope shared-actor queries by `order_id`.
   - **Seed Feasibility & Exact Codes:** Confirm time-overlap/concurrency/past-date seeding and pin exact HTTP codes (`400` vs `403` vs `404` vs `409`) before locking Phase 2 specs.
   - **`@prod_safe` Boundary:** Never mark state-changing endpoints with real IDs as `@prod_safe` (only nil/malformed UUIDs); run real-ID BFLA/RBAC as `@mutating` + state-unchanged assertion.
   - **Spec Truth & Honest Checkboxes:** Discrepancies vs Redmine become `test.fixme`/`test.fail` (never weakened assertions); manual-only/conditional checks stay explicitly labeled; non-deterministic timing/billing fields compare against a control entity.
4. **Targeted User Questions (Only If Needed):**
   - If scope, business rules, or test data have real ambiguity, ask **at most 3–5 concise questions** (prefer multiple-choice with a `(Recommended)` option).
   - Do NOT ask trivial questions you can answer by reading the codebase or OpenAPI spec.

---

## Phase 5: Write the Plan (`plans/active/task-<id>/plan.md`)

**1 Task = 1 Folder Layout:**
- `plans/active/task-<id>/plan.md` — **Mandatory** current specification (`<= 250 lines / 18 KB`). Update facts in-place when contracts clarify; never accumulate retracted history inside `plan.md`.
- `plans/active/task-<id>/worklog.md` — *Optional* execution/debug diary created only for large multi-run tasks.
- `plans/active/task-<id>/review.md` — *Optional* Stage 4 review transcripts created only when code review is requested.
- `plans/active/task-<id>/*` — *Optional* task-local dumps, screenshots, or JSON artifacts (deleted cleanly with the folder after merge).

Write the **main human-readable content of `plan.md` in concise Ukrainian** (requirements, dataset & scenario descriptions, goals/non-goals, open questions, trade-offs, review focus, findings), while keeping **English section headings, linter/metadata tokens** (`Source of Truth:`, `Plan Mode:`, `Plan Status:`, `DRAFT`/`READY`, `VERIFIED`, `Stage A/B/C`, `Modify:`/`Create:`), **file paths, endpoints, JSON fields, Test IDs, tags, CLI commands, and technical logs (`worklog.md` / `review.md`)** in **English**. Keep chat replies brief in Ukrainian.

### Mandatory 5-Part Plan Skeleton

```markdown
# #<id> — [Brief Feature Description]

> **Source of Truth:** Redmine [#<id>](https://redmine.eco-n-tech.co.uk/issues/<id>) (plus paired BE/FE/Figma links)
> **Branch:** `task-<id>`
> **Plan Mode:** `LITE` | `FULL`
> **Plan Status:** `DRAFT` | `READY`

## 1. Requirements Checklist

| Status | Requirement (Source) | Dataset ID(s) | Coverage / Test ID(s) |
| :--- | :--- | :--- | :--- |
| - [ ] | **R1 — [Requirement]:** [Concise, verifiable acceptance criteria] | `D1`, `D2` | `API-FEATURE-001` |

## 2. Dataset & Setup Architecture

### Dataset Discovery Analysis
- **Actors & Roles:** [List every actor/role needed — e.g. Guest, Fresh Contractor A, Verified Contractor B, Company A HR, Company B HR, CRM Manager]
- **Entity Graph & Conditions:** [Interconnected entities & states — e.g. Orders across active/paused/cancelled, Shifts on Day+2/Weekend/Night, Decoy records sharing search token, Far-future empty window]
- **Isolation & Reuse Strategy:** [Which entities are `@prod_safe` read-only vs `@mutating` freshly seeded with run-scoped unique tokens]

### Required Dataset Matrix
| Dataset ID | Actors / Entities | Exact States, Attributes & Conditions | Covers Req(s) | Creation Method (API / Fixture) | Teardown / Cleanup |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `D1` | Fresh Contractor A | Clean phone slot (`deleteByPhoneIfExists` + `createViaCrm`), verified status | `R1`, `R2` | `ContractorsApi` (API) | `CleanupRegistry` (`afterEach`) |
| `D2` | Order A + Shifts (Inclusion) | `status=active`, `no_experience=true`, `weekend=true`, unique token | `R1` | `OrdersApi` (API) | `CleanupRegistry` (`afterEach`) |
| `D3` | Order B (Decoy / Exclusion) | `status=paused`, same unique token, `no_experience=false` (proves precision) | `R1`, `R2` | `OrdersApi` (API) | `CleanupRegistry` (`afterEach`) |

### Execution Sequence (3-Stage Pipeline)
1. **Stage A — Dataset & Factories:** Build/reuse typed data factories & API helpers for `D1..D3` (run-scoped unique tokens, env-portable via `getEnv()`).
2. **Stage B — API-Level Initial Setup:** Clean stale state → create actors (`D1`) → seed dependent entities & decoys (`D2`, `D3`) → register all IDs in `CleanupRegistry`.
3. **Stage C — Test Execution & Verification:** Run targeted API/Web/Mobile/E2E specs against `D1..D3` → dual UI+API persistence assertions → guaranteed `CleanupRegistry` teardown.

## 3. Implementation Plan

### Goals
- [Concrete, verifiable outcome 1]

### Non-Goals
- [Explicitly excluded work to prevent agent scope drift]

### Verified Facts (Evidence Ledger)

| Fact / Contract | Verification Source / Command | Status |
| :--- | :--- | :--- |
| `GET /api/...` returns `{ ... }` | `npm run api:lookup -- ...` | `VERIFIED` |
| `shared/api/{ds,dsb,common}/...ts` exists | `read_file` | `VERIFIED` |

### Open Questions & Blockers

| Q-ID | Unknown | Impacts (R / TC) | Where to Verify | Blocker |
| :--- | :--- | :--- | :--- | :--- |
| `Q-1` | *(List only genuine unknowns; omit rows or write `None` when clear)* | `R1` | `dev` probe / Swagger / BA | `no` |

### Architectural Trade-offs (Mandatory in FULL mode)

- **Option A (Chosen):** ... — pros / cons
- **Option B (Rejected):** ... — why rejected
- **10x Change-Cost & Negative Constraints:** Adding a new case/entity requires editing only `<single-source-of-truth>`; DO NOT hardcode repeated cases inline in `*.spec.ts`.

### Implementation Tasks

> Order tasks strictly by the 3-Stage Pipeline: **Stage A (Dataset/Helpers/Schemas)** → **Stage B (API Setup/Seeding Fixtures)** → **Stage C (Test Execution + Docs/Sync)**.
> For large `FULL` plans (`>= 10 TC`), start Stage C with a **Pilot / Contract Probe (1–2 TC)** against `dev` before generating the remaining cases, and batch execution into groups of **5–8 TC** when total cases exceed 12.
> Mark dependencies explicitly: `[depends: T1]` or `[parallel]`.

#### T1 (Stage A): [Dataset Builders / API Helpers / Zod Schemas] `[parallel]`
- **Files:**
  - Modify: `exact/existing/file.ts`
  - Create: `exact/new/helper.ts`
- - [ ] Step 1: Implement typed builder/API helpers for `D1..D3`
- - [ ] Step 2: Verify via: `npm run typecheck`

#### T2 (Stage B): [API-Level Initial Setup & Precondition Seeding] `[depends: T1]`
- **Files:**
  - Create: `exact/new/setup.fixture.ts` (in `shared/helpers/`)
- - [ ] Step 1: Implement idempotent setup (`D1` actors → `D2..D3` entities → `CleanupRegistry`)
- - [ ] Step 2: Verify via: `npm run typecheck`

#### T3 (Stage C): [Feature Test Specs & Verification] `[depends: T2]`
- **Files:**
  - Create: `exact/new/file.positive.api.spec.ts`
- **Test IDs & Tags:** `[API-FEATURE-001]` `@ds_api @smoke @mutating @positive`
- - [ ] Step 1: Implement tests consuming `D1..D3` with recall + precision + persistence assertions
- - [ ] Step 2: Verify via: `npm run verify` (and targeted test command)

### Review Focus (Top Failure Modes)
1. [Failure mode 1 + expected behavior + which task/dataset covers it]
2. [Failure mode 2 + ...]

## 4. Test List

| ID | File | Tags | Dataset | Scenario & Assertions | Cleanup |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `API-FEATURE-001` | `feature.positive.api.spec.ts` | `@ds_api` `@mutating` `@smoke` `@positive` | `D1`, `D2`, `D3` | ... | `CleanupRegistry` |

## Findings & Discovered Weak Spots
- *(Updated during execution)*
```

---

## Phase 6: Mechanical Verification Gate (Mandatory Before Sign-Off)

**NEVER declare a plan ready based on self-review alone.** Run the deterministic plan verifier (accepts either `plan.md` or the task folder):

```bash
node .agents/skills/zero-trust-planning/scripts/verify-plan.mjs plans/active/task-<id>/plan.md
```

### What `verify-plan.mjs` Enforces Mechanically
1. **Required Sections:** `Source of Truth`, `Requirements Checklist`, `Dataset & Setup Architecture`, `Implementation Plan`, `Goals`, `Non-Goals`, `Verified Facts`, `Tasks`, `Review Focus`, and `Test List`.
2. **Non-Empty `Non-Goals`:** Fails if `Non-Goals` has no concrete bullet items.
3. **Multi-Entity Dataset Matrix & 3-Stage Execution Sequence (`FULL` mode):** Fails (`MISSING_DATASET_MATRIX` / `MISSING_EXECUTION_SEQUENCE`) if the `Dataset & Setup Architecture` section lacks concrete dataset rows (`D1`, entities/conditions) or fails to define the explicit 3-stage sequence (`Stage A` Dataset -> `Stage B` API Setup -> `Stage C` Test Execution).
4. **Real Existing File Paths:** Every path listed under `Modify:` / `Read:` / `Existing:` is checked on disk (`fs.existsSync`). Missing paths fail the gate.
5. **No Unresolved Blockers in `READY` Plans:** If `Plan Status: READY`, any `[UNVERIFIED`, `TBD`, `TODO`, or `Blocker: yes` / `так` row in `Open Questions & Blockers` fails the gate.
6. **Zero Duplicate Test Case IDs:** Every `[PREFIX-FEATURE-NNN]` ID in the plan is checked against `docs/test-registry.json` (excluding paths marked `Modify:`) to catch collisions early.
7. **Actionable Checkboxes & Verification Commands:** Verifies the plan has `- [ ]` tasks and at least one explicit verification command (`npm run ...` / `npx ...` / `node ...`).
8. **Concrete Oracles & Traceability:** Fails on vague expected-result phrases (`VAGUE_EXPECTED_RESULT`: *"works correctly"*, *"as expected"*, *"працює коректно"*, *"без помилок"*), enforces `R1..Rn ↔ Test List` mapping on `READY` plans (`UNMAPPED_REQUIREMENT` / `ORPHAN_REQUIREMENT_TEST_ID`), enforces `<= 4 TC` in `LITE` mode (`LITE_SCOPE_EXCEEDED`), and warns (`PLAN_OVERSIZED`) if `plan.md` exceeds 250 lines or 18 KB.

### Independent Critic Check (`FULL` Mode Only)
For `FULL` plans touching 3+ files or cross-system E2E flows:
- Spawn a fresh `research` subagent (Skeptical Plan Critic) to read the plan + referenced files and report any hidden assumptions, missing negative/boundary cases, or unverified claims.
- Fix any valid findings, re-run `verify-plan.mjs` until exit code `0`, then present the short summary + plan link to the user.
