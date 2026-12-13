# APPDS — Master Rules (Single Source of Truth)

> Always-loaded master reference for all APPDS agents (`qa-planner`, `mobile-qa`, `admin-api-qa`, `qa-reviewer`, and orchestrators). These rules override generic skill defaults (such as verbose chat summaries in `redmine-issue`).

---

## 1. Instant Task-Link Trigger (Planning First, Zero Chat Bloat)

Whenever the user provides a Redmine / task tracker URL or ticket ID (even as a bare URL without the `task` prefix), **immediately** execute Stage 1 (`qa-planner`):

1. **Fetch Full Context:** Fetch the ticket (description, comments/journals, attachments, linked BE/FE/related issues, and Figma comments if referenced).
2. **Big Tech, Lightweight-Test & Combinatorial Data Planning:** Before drafting tasks, follow this mandatory step-by-step analysis:
   - **Big Tech Lookup:** Consult `config/qa-test-standards.json` (and use `perplexity_search` when needed) to ask *"How would Big Tech test this? What tools, approaches, and principles apply?"* Record any newly discovered principles in `config/qa-test-standards.json`.
   - **Full Requirement & Combination Breakdown:** List all requirements, positive/negative variations, single filters, and multi-filter combinations (e.g., `no_experience`, `no_experience + weekend`, `no_experience + night_shift + weekend`, far-future empty state), and specify exact test case counts per layer.
   - **Step 1 API Data Preparation Matrix:** Plan the exact synthetic data (users, orders, shift dates, tags, exclusion records) to seed via API BEFORE writing any test so no filter ever returns 0 results by accident.
   - **Lightweight Test Principle (`LIGHTWEIGHT_API_SETUP_UI_SCOPE`):** Handle ALL setup/teardown (user deletion/creation, order seeding, cleanup) under the hood via fast API calls (`ContractorsApi`, `OrdersApi`, `CleanupRegistry`). UI tests MUST ONLY exercise the feature under test — **NEVER** include UI registration, unnecessary login/logout loops, or unrelated creation flows in feature UI tests.
   - **Codebase Grounding:** Check `npm run api:lookup`, `docs/repo-map.md`, and `docs/test-registry.json`. Never guess endpoints, fields, selectors, or test IDs.
3. **Create Task Branch:** Immediately create/switch to `task-<id>` (e.g., `task-23555`) when starting a new task.
4. **Write Structured Plan:** Create `plans/active/YYYY-MM-DD-<id>-<slug>.md` using the **Mandatory 4-Part Plan Structure** below. The plan must be concise yet sufficiently detailed for any model/agent to execute without guesswork.
5. **Mechanical Gate:** Validate the plan with:
   ```bash
   node .agents/skills/zero-trust-planning/scripts/verify-plan.mjs plans/active/<plan-file>.md
   ```
   Fix any errors until exit code `0`.
6. **Approval Gate:** **STOP** and wait for explicit user approval before modifying any source or test files.

---

## 2. Mandatory 4-Part Plan Structure (`plans/active/*.md`)

Write all plans in **concise, structured English** (tables, bullets, exact file paths, ordered `- [ ]` checkboxes) in this exact order:

1. **Title & Header Metadata**
   - `# #<id> — <Brief Description>`
   - `> **Source of Truth:** Redmine [#<id>](https://redmine.eco-n-tech.co.uk/issues/<id>)` (+ paired BE/FE ticket URLs & Figma links)
   - `> **Branch:** \`task-<id>\`` | `> **Plan Mode:** \`FULL\` | \`LITE\`` | `> **Plan Status:** \`DRAFT\` | \`READY\``
2. **`## 1. Requirements Checklist`**
   - Ordered `- [ ]` table/list of every requirement extracted from description, comments/journals, attachments, and Figma.
   - Track coverage status and assign covering Test ID(s) (`[PREFIX-FEATURE-NNN]`), marking unknowns as `[UNVERIFIED — ...]` or `[ASSUMPTION — ...]`.
   - Every requirement must be covered by tests and verified as met before task completion.
3. **`## 2. Implementation Plan`**
   - `### Goals` & `### Non-Goals` (concrete outcomes and explicit exclusions).
   - `### Verified Facts (Evidence Ledger)` (grounded endpoints, files, schemas, registry ID checks with `VERIFIED` status).
   - `### Architectural Trade-offs` (in `FULL` mode: compare 2+ options + 10x change-cost / data-driven single source of truth).
   - `### Implementation Tasks` (exact `Modify:` / `Create:` file paths + ordered `- [ ]` execution steps with runnable verification commands).
   - `### Review Focus` (Top 5 failure modes / edge cases + which task covers each).
4. **`## 3. Test List`**
   - Per-layer matrix (`API`, `Web`, `Mobile iOS`, `E2E`) listing Test Case ID, spec file, exact 3-axis tags, scenario & assertions, and `CleanupRegistry` teardown.
5. **`## Findings & Discovered Weak Spots`**
   - Updated during execution with discovered bugs, regressions, and observations.

---

## 3. Ultra-Brief Chat Discipline (Strict, Everywhere)

- **Core Essence Only:** Every chat message MUST be **1–2 concise sentences** with only the absolute core essence.
- **Zero Chat Duplication:** NEVER output requirements lists, analyses, tables, checklists, or walls of text in chat — all details go strictly into `plans/active/*.md`.
- **Standard Plan Reply:** Link the plan file (`[file.md](file:///...)`) and ask for approval (plus at most 1–3 brief blocking questions only if genuine ambiguity remains).

---

## 4. Lean Execution, Opt-In Review & Git Lifecycle

- **Targeted Tests Only:** Never run 900+ global mutation checks or unrelated suites during task execution. Run ONLY tests relevant to the current task (`repeat_each=1`, `run_mutation_check=False` by default).
- **Coverage → Run → Verdict → Wait:** First ensure the task requirements are covered by tests, run those task-specific tests, verify whether the task works as required, give a concise verdict (**implemented / not implemented** + plan link), and **wait for the user's command** before proceeding further.
- **Review ONLY on Explicit Command:** Skip `qa-reviewer` by default (`skip_review=True`). Run code review ONLY when the user explicitly gives the command to review.
- **Mode Prefix (`task` vs `feat`) & Links:**
  - `task` prefix OR Redmine/task URL → **`FULL` mode** (`qa-planner` + `verify-plan.mjs` → user approval → `run_workflow` with `scripts/qa-orchestrator.py` running targeted tests only + `skip_review=True` → concise verdict awaiting user command). Run `qa-reviewer` (`run_review=True`) only on explicit review request.
  - `feat` prefix → **`LITE` mode** (short plan or direct edit + `npm run verify` + targeted tests).
- **Issue Traceability in Code:** Embed the full Redmine issue URL directly in every spec's `describe(...)` / `test.describe(...)` title.
- **Feature Docs & Sync:** Every feature spec folder must have a `README.md` (Run Commands table first, then coverage summary). Always run `npm run registry:sync`, `npm run wiki:sync`, `npm run verify`, and `npm run test:infra` after spec changes.
- **Merging to `main`:** Delete the `dev` tag (if present), merge the task branch into `main`, then delete the merged branch both locally and on `origin`.
