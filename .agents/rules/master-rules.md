# APPDS — Master Rules (Single Source of Truth)

> Always-loaded master reference for all APPDS agents (`qa-planner`, `mobile-qa`, `admin-api-qa`, `web-qa`, `qa-reviewer`, and orchestrators). These rules override generic skill defaults (such as verbose chat summaries in `redmine-issue`).

---

## 1. Instant Task-Link Trigger (Planning First, Zero Chat Bloat)

Whenever the user provides a Redmine / task tracker URL or ticket ID (even as a bare URL without the `task` prefix), **immediately** execute Stage 1 (`qa-planner`):

1. **Fetch Full Context & Reconcile Contradictions:** Read the ticket in full (description, **all comments/journals chronologically** so newer decisions override stale text, attachments, checklists), follow **all companion/referenced issues (`#<id>`, URLs, paired BE/FE/Mobile tickets, Figma comments)** mentioned in text or comments, and cross-check for contradictions before extracting `R1..Rn`. If any info or access is missing (inaccessible ticket/attachment/Figma/MR/env), **never guess or silently skip** — record it in `Open Questions & Blockers` (`Blocker: yes`) and flag it to the user.
2. **Big Tech, Multi-Entity Dataset & 3-Stage Pipeline Planning:** Before drafting tasks, follow this mandatory step-by-step analysis:
   - **Big Tech Lookup:** Consult `config/qa-test-standards.json` (and use `perplexity_search` when needed) to ask *"How would Big Tech test this? What tools, approaches, and principles apply?"* Record any newly discovered principles in `config/qa-test-standards.json`.
   - **Multi-Entity Dataset Discovery (Derived from Requirements):** Think beyond a single contractor/user — analyze all actors/roles (Actor A vs Actor B, Guest/Verified/Blocked contractors, Company A vs Company B HR, CRM Manager) and interconnected entities/states (orders, shifts, dates, tags, statuses, permits, capacities). Map every requirement (`R1..Rn`) to explicit Dataset IDs (`D1..Dk`) covering Inclusion (Recall), Exclusion/Decoy (Precision), and Boundary/Empty states.
   - **Full Requirement & Combination Breakdown:** List all requirements, positive/negative variations, single filters, and multi-filter combinations, and specify exact test case counts per layer.
   - **Strict 3-Stage Execution Sequence (`THREE_STAGE_EXECUTION_PIPELINE`):** Always structure the plan and tasks in order: **Stage A (Dataset & Factories)** → **Stage B (API-Level Initial Setup & Precondition Seeding + `CleanupRegistry`)** → **Stage C (Test Execution, Dual Verification & Teardown)**.
   - **Lightweight Test Principle (`LIGHTWEIGHT_API_SETUP_UI_SCOPE`):** Handle ALL setup/teardown under the hood via fast API calls (`ContractorsApi`, `OrdersApi`, `CleanupRegistry`). UI tests MUST ONLY exercise the feature under test — **NEVER** include UI registration, unnecessary login/logout loops, or unrelated creation flows in feature UI tests.
   - **BE-Only vs FE/Full-Stack Phased Strategy & Mandatory UI Demo Video (`FE_API_FIRST_FLOW_AND_UI_DEMO_VIDEO`):**
     - *Backend-only tasks:* Implement & verify backend APIs strictly (positive, negative, BVA, OWASP, contracts) per `config/qa-test-standards.json`.
     - *Frontend / Full-Stack (FE + BE) tasks:* Always execute in 3 mandatory phases: **(1) Backend API suite** (contracts, positive, negative, BVA, security) → **(2) Full E2E API flow without UI** (proving requests, payloads, validation, responses, and status codes end-to-end) → **(3) UI Walkthrough Demo with Video Recording** (planned during Stage 1 with full dataset seeded via API **BEFORE** opening the browser / starting recording so there are zero dead frames; demonstrates every UI variation/scenario and saves a universal H.264 `.mp4` (`yuv420p`, `+faststart`) in `TaskVideo/<issue-id>/` ready for the QA report).
   - **Codebase Grounding:** Check `npm run api:lookup`, `docs/repo-map.md`, and `docs/test-registry.json`. Never guess endpoints, fields, selectors, or test IDs.
3. **Create Task Branch:** Immediately create/switch to `task-<id>` (e.g., `task-23555`) when starting a new task.
4. **Write Structured Plan (1 Task = 1 Folder):** Create `plans/active/task-<id>/plan.md` (no date prefix) using the **Mandatory 5-Part Plan Structure** below. Keep `plan.md` lean (`<= 250 lines / 18 KB`, current truth updated in-place). Place optional companion artifacts (`worklog.md` for debug/run diaries, `review.md` for Stage 4 reports, screenshots/JSON dumps) in the **same** `plans/active/task-<id>/` folder so all task files stay grouped and delete cleanly on merge.
5. **Mechanical Gate:** Validate the plan with:
   ```bash
   node .agents/skills/zero-trust-planning/scripts/verify-plan.mjs plans/active/task-<id>/plan.md
   ```
   Fix any errors until exit code `0`.
6. **Approval Gate:** **STOP** and wait for explicit user approval before modifying any source or test files.

---

## 2. Mandatory 5-Part Plan Structure (`plans/active/task-<id>/plan.md`)

Write the **main human-readable prose of `plan.md` in concise Ukrainian** (title description, `Requirements Checklist`, dataset descriptions, `Goals`, `Non-Goals`, `Open Questions & Blockers`, `Architectural Trade-offs`, `Review Focus`, test scenario descriptions, and `Findings`) for fast human review. Keep **section headings, metadata keys/tokens** (`Source of Truth:`, `Plan Mode:`, `Plan Status:`, `DRAFT`/`READY`, `VERIFIED`, `Stage A/B/C`, `Modify:`/`Create:`), **file paths, endpoints, JSON fields, Test IDs, tags, CLI commands, and companion machine/code notes** in **English** so `verify-plan.mjs` and coding agents parse them cleanly. Follow this exact section order:

1. **Title & Header Metadata**
   - `# #<id> — <Brief Description>`
   - `> **Source of Truth:** Redmine [#<id>](https://redmine.eco-n-tech.co.uk/issues/<id>)` (+ paired BE/FE ticket URLs & Figma links)
   - `> **Branch:** \`task-<id>\`` | `> **Plan Mode:** \`FULL\` | \`LITE\`` | `> **Plan Status:** \`DRAFT\` | \`READY\``
2. **`## 1. Requirements Checklist`**
   - Ordered `- [ ]` table/list of every requirement (`R1..Rn`) extracted from description, comments/journals, attachments, and Figma.
   - Track coverage status, map each requirement to its Dataset ID(s) (`D1..Dk`), and assign covering Test ID(s) (`[PREFIX-FEATURE-NNN]`), marking unknowns as `[UNVERIFIED — ...]` or `[ASSUMPTION — ...]`.
   - Every requirement must be covered by tests and verified as met before task completion.
3. **`## 2. Dataset & Setup Architecture`** *(Derived directly from Requirements — BEFORE Implementation Tasks)*
   - `### Dataset Discovery Analysis` (multi-actor/role topology beyond 1 user, interconnected entity graph & states, inclusion + decoy/exclusion + boundary/empty coverage, isolation strategy).
   - `### Required Dataset Matrix` (`Dataset ID (D1..Dk)` | `Actors / Entities` | `Exact States, Attributes & Conditions` | `Covers Req(s)` | `Creation Method (API / Fixture)` | `Teardown / Cleanup`).
   - `### Execution Sequence (3-Stage Pipeline)`: **Stage A** (Dataset & Factories) → **Stage B** (API-Level Initial Setup & Precondition Seeding + `CleanupRegistry`) → **Stage C** (Test Execution, Dual Verification & Teardown).
4. **`## 3. Implementation Plan`**
   - `### Goals` & `### Non-Goals` (concrete outcomes and explicit exclusions).
   - `### Verified Facts (Evidence Ledger)` (grounded endpoints, files, schemas, registry ID checks with `VERIFIED` status).
   - `### Open Questions & Blockers` (optional when empty, mandatory if unknowns exist: `Q-ID | Unknown | Impacts (R/TC) | Where to Verify | Blocker (yes/no)`; `READY` requires 0 active blockers).
   - `### Architectural Trade-offs` (in `FULL` mode: compare 2+ options + 10x change-cost / data-driven single source of truth).
   - `### Implementation Tasks` (ordered strictly Stage A → Stage B → Stage C; exact `Modify:` / `Create:` file paths + ordered `- [ ]` execution steps with runnable verification commands; for large `FULL` plans with `>= 10 TC`, start Stage C with a **Pilot / Contract Probe** of 1–2 TC and split execution into batches of 5–8 TC).
   - `### Review Focus` (Top 5 failure modes / edge cases + which task/dataset covers each).
5. **`## 4. Test List`**
   - Per-layer matrix (`API`, `Web`, `Mobile iOS`, `E2E`) listing Test Case ID, spec file, exact 3-axis tags, Dataset ID(s) (`D1..Dk`), concrete scenario & assertions (no vague phrases like *"works correctly"* / *"as expected"*), and `CleanupRegistry` teardown.
6. **`## Findings & Discovered Weak Spots`**
   - Keep strictly to concise current findings (`<= 10` one-line bullets). Offload lengthy execution diaries, retracted hypotheses, and multi-round review transcripts to optional `worklog.md` / `review.md` inside `plans/active/task-<id>/`.

---

## 3. Ultra-Brief Chat Discipline (Strict, Everywhere)

- **Always Reply in Ukrainian:** Even when the user writes prompts/tasks in English, ALWAYS write chat replies in **Ukrainian** (and write the main human-readable prose of `plan.md` in Ukrainian, keeping section headers, technical tokens/paths/IDs, and code in English).
- **Core Essence Only:** Every chat message MUST be **1–2 concise sentences** in Ukrainian with only the absolute core essence.
- **Zero Chat Duplication:** NEVER output requirements lists, analyses, tables, checklists, or walls of text in chat — all details go strictly into `plans/active/*.md`.
- **Standard Plan Reply:** Link the plan file (`[file.md](file:///...)`) and ask for approval in Ukrainian (plus at most 1–3 brief blocking questions only if genuine ambiguity remains).

---

## 4. Lean Execution, Opt-In Review & Git Lifecycle

- **Targeted Tests Only:** Never run 900+ global mutation checks or unrelated suites during task execution. Run ONLY tests relevant to the current task (`repeat_each=1`, `run_mutation_check=False` by default).
- **Coverage → Run → Verdict → Wait:** First ensure the task requirements are covered by tests, run those task-specific tests, verify whether the task works as required, give a concise verdict (**implemented / not implemented** + plan link), and **wait for the user's command** before proceeding further.
- **Review ONLY on Explicit Command:** Skip `qa-reviewer` by default (`skip_review=True`). On an explicit review request, use Stage 4 directly. Inspect changed code, structure, architectural decisions, correctness, and affected callers. Use static checks only. The user handles test execution, including mobile device runs. Missing runtime results or devices do not block a code-review verdict.
- **Mode Prefix (`task` vs `feat`) & Links:**
  - `task` prefix OR Redmine/task URL → **`FULL` mode** (`qa-planner` + `verify-plan.mjs` → user approval → `run_workflow` with `scripts/qa-orchestrator.py` running targeted tests only + `skip_review=True` → concise verdict awaiting user command). An explicit review request uses the standalone Stage 4 role. The orchestrator combines implementation and verification, so it is only used when implementation is requested.
  - `feat` prefix → **`LITE` mode** (short plan or direct edit + `npm run verify` + targeted tests).
- **Issue Traceability in Code:** Embed the full Redmine issue URL directly in every spec's `describe(...)` / `test.describe(...)` title.
- **Feature Docs & Sync:** Every feature spec folder must have a `README.md` (Run Commands table first, then coverage summary). Always run `npm run registry:sync`, `npm run wiki:sync`, `npm run verify`, and `npm run test:infra` after spec changes.
- **Merging to `main`:** Delete the entire task plan folder `plans/active/task-<id>/` (or legacy `plans/active/task-<id>.md`) as part of the merge (also enforced via `.husky/post-merge` + `gc-hygiene.mjs --fix-plans`), delete the `dev` tag if present, merge into `main`, and delete the merged branch both locally and on `origin`.
