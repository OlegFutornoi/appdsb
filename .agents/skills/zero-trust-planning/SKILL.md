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
| **`LITE`** | User prompt starts with **`feat`**, OR 1–2 files, isolated bug fix, single spec update, clear contract | Grounding check + short plan (`Goals`, `Non-Goals`, `Verified Facts`, 3–5 `- [ ]` tasks) + `verify-plan.mjs` + direct execution & `npm run verify` |
| **`FULL`** | User prompt starts with **`task`** (100% mandatory!), OR new feature, Redmine issue, API + Web/Mobile, cross-system E2E, 3+ files, or ambiguous requirements | All 5 phases below + mandatory `run_workflow` via `scripts/qa-orchestrator.py` (Phase 0 -> Author -> Code Gate -> Independent Adversarial `qa-reviewer`) |

---

## Phase 2: Zero-Trust Evidence Grounding (No Blind Trust)

Verify every claim against ground truth BEFORE proposing a plan. Record every verified item in the plan's **Verified Facts (Evidence Ledger)** table.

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

## Phase 3: Adversarial Interrogation & Scalability Check (Before Locking the Plan)

Stress-test both the requirements and the architecture (inspired by *Amazon Working Backwards*, *Google Design Docs*, and *grill-me*):

1. **Find Contradictions & Gaps:** Compare Redmine description, comments, OpenAPI schema, and existing code. Flag every mismatch.
2. **Architecture & Scalability Check (Anti-Hardcoding):**
   - **Rule of Three (Data-Driven First):** If the task involves **3+ similar entities** (analytics events, roles, permission matrices, statuses, validation/BVA rows), **DO NOT** hardcode them inline inside `*.spec.ts`. Define a typed **Single Source of Truth** (catalog/registry/schema) and drive tests declaratively from it.
   - **10x Change-Cost Test:** Ask *"What changes if we add the 101st event or update a field across 30 cases?"* Target **O(1) change cost** (1 place to edit, tests pick it up automatically).
   - **2+ Options Before Code (`FULL` mode):** Compare at least 2 concrete architectural options with pros/cons and explicit **Negative Constraints** (what NOT to hardcode/duplicate).
3. **Top 5 Failure Modes (`Review Focus`):** List the 5 most likely ways this feature or test suite could fail or give false positives (e.g., wrong role/BOLA, empty/boundary inputs, leaked test data without `CleanupRegistry`, hardcoded env values breaking `staging`/`prod`, async race conditions).
4. **Targeted User Questions (Only If Needed):**
   - If scope, business rules, or test data have real ambiguity, ask **at most 3–5 concise questions** (prefer multiple-choice with a `(Recommended)` option).
   - Do NOT ask trivial questions you can answer by reading the codebase or OpenAPI spec.

---

## Phase 4: Write the Plan (`plans/active/YYYY-MM-DD-<slug>.md`)

Write the plan in **concise, structured English** (tables, bullets, exact paths, ordered `- [ ]` checkboxes). Keep chat replies brief in the user's language.

### Mandatory Plan Skeleton

```markdown
# #<id> — [Brief Feature Description]

> **Source of Truth:** Redmine [#<id>](https://redmine.eco-n-tech.co.uk/issues/<id>) (plus paired BE/FE/Figma links)
> **Branch:** `task-<id>`
> **Plan Mode:** `LITE` | `FULL`
> **Plan Status:** `DRAFT` | `READY`

## 1. Requirements Checklist

| Status | Requirement (Source) | Coverage / Test ID(s) |
| :--- | :--- | :--- |
| - [ ] | **R1 — [Requirement]:** [Concise, verifiable acceptance criteria] | `API-FEATURE-001` |

## 2. Implementation Plan

### Goals
- [Concrete, verifiable outcome 1]

### Non-Goals
- [Explicitly excluded work to prevent agent scope drift]

### Test Data & Clean-State Matrix
| Layer | Precondition / User State | Seeded Entities & Attributes | Teardown / Cleanup |
| :--- | :--- | :--- | :--- |
| API (`#BE`) | Guest + `DS_CONTRACTOR_1` token | Order A (`Day+2`, `Day+5`), Order B (`tag` + `city`) | `CleanupRegistry` (`afterEach`) |
| Mobile (`#App`) | Guest + fresh API-created user (`deleteByPhoneIfExists` + `createViaCrm`, NO UI registration) | Distinct orders covering every button, filter chip, and combination + exclusion order | UI logout + `CleanupRegistry` (orders + user) |

### Verified Facts (Evidence Ledger)

| Fact / Contract | Verification Source / Command | Status |
| :--- | :--- | :--- |
| `GET /api/...` returns `{ ... }` | `npm run api:lookup -- ...` | `VERIFIED` |
| `shared/api/{ds,dsb,common}/...ts` exists | `read_file` | `VERIFIED` |

### Architectural Trade-offs (Mandatory in FULL mode)

- **Option A (Chosen):** ... — pros / cons
- **Option B (Rejected):** ... — why rejected
- **10x Change-Cost & Negative Constraints:** Adding a new case/entity requires editing only `<single-source-of-truth>`; DO NOT hardcode repeated cases inline in `*.spec.ts`.

### Implementation Tasks

> Slice vertically: each task produces a testable deliverable with exact file paths, tags, and a runnable verification command.
> Mark dependencies explicitly: `[depends: T1]` or `[parallel]`.

#### T1: [Short Task Title] `[parallel]`
- **Files:**
  - Modify: `exact/existing/file.ts`
  - Create: `exact/new/file.spec.ts`
- **Test IDs & Tags:** `[API-FEATURE-001]` `@ds_api @smoke @prod_safe @positive`
- [ ] Step 1: ...
- [ ] Step 2: Verify via: `npm run verify` (or targeted test command)

### Review Focus (Top Failure Modes)
1. [Failure mode 1 + expected behavior + which task tests it]
2. [Failure mode 2 + ...]

## 3. Test List

| ID | File | Tags | Scenario & Assertions | Cleanup |
| :--- | :--- | :--- | :--- | :--- |
| `API-FEATURE-001` | `feature.positive.api.spec.ts` | `@ds_api` `@prod_safe` `@smoke` `@positive` | ... | Read-only |

## Findings & Discovered Weak Spots
- *(Updated during execution)*
```

---

## Phase 5: Mechanical Verification Gate (Mandatory Before Sign-Off)

**NEVER declare a plan ready based on self-review alone.** Run the deterministic plan verifier:

```bash
node .agents/skills/zero-trust-planning/scripts/verify-plan.mjs plans/active/<your-plan>.md
```

### What `verify-plan.mjs` Enforces Mechanically
1. **Required Sections:** `Source of Truth`, `Requirements Checklist`, `Implementation Plan`, `Goals`, `Non-Goals`, `Verified Facts`, `Tasks`, `Review Focus`, and `Test List`.
2. **Non-Empty `Non-Goals`:** Fails if `Non-Goals` has no concrete bullet items.
3. **Real Existing File Paths:** Every path listed under `Modify:` / `Read:` / `Existing:` is checked on disk (`fs.existsSync`). Missing paths fail the gate.
4. **No Unresolved Blockers in `READY` Plans:** If `Plan Status: READY`, any `[UNVERIFIED`, `TBD`, or `TODO` marker fails the gate.
5. **Zero Duplicate Test Case IDs:** Every `[PREFIX-FEATURE-NNN]` ID in the plan is checked against `docs/test-registry.json` (excluding paths marked `Modify:`) to catch collisions early.
6. **Actionable Checkboxes & Verification Commands:** Verifies the plan has `- [ ]` tasks and at least one explicit verification command (`npm run ...` / `npx ...` / `node ...`).

### Independent Critic Check (`FULL` Mode Only)
For `FULL` plans touching 3+ files or cross-system E2E flows:
- Spawn a fresh `research` subagent (Skeptical Plan Critic) to read the plan + referenced files and report any hidden assumptions, missing negative/boundary cases, or unverified claims.
- Fix any valid findings, re-run `verify-plan.mjs` until exit code `0`, then present the short summary + plan link to the user.
