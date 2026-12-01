# Enterprise Zero-Trust QA Orchestrator v2 — Zero-Trust Plan

> **Source of Truth:** User request — upgrade APPDS orchestrator across all 8 enterprise Harness Engineering pillars (benchmarking Stripe Minions, OpenAI Codex, Anthropic Long-Running Harnesses, Meta ACH, Uber FlakyGuard).
> **Plan Mode:** `FULL`
> **Plan Status:** `READY`

## Goals & Non-Goals

### Goals

- Implement all 8 enterprise orchestrator pillars across `scripts/qa-orchestrator.py`, companion deterministic Node CLIs, `package.json`, `.github/workflows/ci.yml`, and `tests/api/infra/`:
    1. **Isolation, Parallel Fan-Out & Safe Rollback:** pre-flight git snapshot, `workspace="share"`/`"branch"` support, `parallel_tasks` with deterministic path-claim overlap validation, and safe rollback/artifact preservation on failure.
    2. **Durable State, Checkpointing, Context Rotation & Two-Strike Circuit Breaker:** persistent `logs/orchestrator/<run_id>/state.json`, `resume_run_id` recovery, per-round fresh context rotation, identical-error hash circuit breaker, and wall-clock time budget.
    3. **Heuristic Changed-Spec Auto-Execution & Zero-Truncation Diff:** `scripts/select-affected-tests.mjs` + `--repeat-each` support in `scripts/run-tests.mjs`, automatic `--plan` wiring into `verify-diff.mjs`, and smart per-file diff budgeting with complete manifest for `qa-reviewer`.
    4. **Behavioral Fault-Seeding / Mutation Gate:** `scripts/mutation-check.mjs` (`npm run test:mutation`) validating changed Zod schemas against adversarial mutants and verifying spec assertion non-vacuity.
    5. **Observability & Telemetry Ledger:** persistent `logs/orchestrator-runs.jsonl` + OpenTelemetry-compatible span traces (`trace.json`) + `scripts/orchestrator-metrics.mjs` (`npm run report:orchestrator`).
    6. **Offline & Live Harness Eval Suite:** `scripts/eval-harness.mjs` (`npm run eval:harness`) testing AST auditor, diff verifier, plan verifier, query sanitizer, path-claim validator, and circuit breaker against poisoned inputs, plus `scripts/eval-agents.py` for on-demand live LLM critic/reviewer evals.
    7. **Closed-Loop Memory, Flake Integration & GC Hygiene:** `scripts/orchestrator-memory.mjs` feeding past blockers + `flake-tracker.mjs` quarantine into Phase 0/1, automatic `flakes:record` after Phase 2 test runs, `scripts/gc-hygiene.mjs` (`npm run gc:check`), and active PR/push gates in `.github/workflows/ci.yml`.
    8. **Least-Privilege Security Boundaries & Evidence Bundle:** cryptographic pre/post git digest read-only enforcement for Phase 0 & Phase 3, `perplexity_reason` → `perplexity_search` fix, `<UNTRUSTED_DATA>` prompt-injection framing, prod/destructive command guard, and signed `evidence.json` + `evidence.md` bundle per run.

### Non-Goals (Out of Scope)

- Introducing external cloud infrastructure or paid third-party SaaS (Datadog, Temporal Cloud, LangSmith) — all state, telemetry, and evals remain local-first, zero-dependency, and OpenTelemetry-export-ready.
- Rewriting existing product test suites (`tests/api/ds`, `tests/api/dsb`, `tests/web`, `tests/mobile`).
- Enabling automatic live test runs against `staging` or `prod` inside CI without explicit credentials/manual dispatch.

## Verified Facts (Evidence Ledger)

| Fact / Contract                                                                                                                                                         | Verification Source / Command                                     | Status     |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------- | :--------- |
| `scripts/qa-orchestrator.py` runs under Python 3.13.3 via `run_workflow` supporting `agent`, `parallel`, `pipeline`, `phase`, `log`, `workspace="share"                 | "branch"                                                          | "inherit"` | `read_file` on `scripts/qa-orchestrator.py` & `run-workflow/SKILL.md`; `python3 --version` | `VERIFIED` |
| `scripts/qa-orchestrator.py:174` references `perplexity_reason` which returns 403 on Search-only API key; `perplexity_search` & `scripts/perplexity-benchmark.mjs` work | Live MCP call + `read_file` on `scripts/perplexity-benchmark.mjs` | `VERIFIED` |
| `.agents/skills/zero-trust-review/scripts/verify-diff.mjs` already supports `--plan` and `--strict`, but `qa-orchestrator.py:253` omits both                            | `read_file` on `verify-diff.mjs` & `qa-orchestrator.py`           | `VERIFIED` |
| `scripts/run-tests.mjs` automatically calls `flake-tracker.mjs record` but does not yet accept `--repeat-each=<N>`                                                      | `read_file` on `scripts/run-tests.mjs`                            | `VERIFIED` |
| `.github/workflows/ci.yml` currently only has `workflow_dispatch` with `pull_request`/`push` commented out                                                              | `read_file` on `.github/workflows/ci.yml`                         | `VERIFIED` |
| Existing infra test IDs end at `API-INFRA-007`; new IDs start at `API-INFRA-008`                                                                                        | `grep -o 'API-INFRA-[0-9]*' docs/test-registry.json`              | `VERIFIED` |
| `logs/` is already in `.gitignore` (line 28)                                                                                                                            | `read_file` on `.gitignore`                                       | `VERIFIED` |

## Architectural Trade-offs

- **Option A (Chosen): Modular Local-First Harness (Python Orchestrator + Zero-Dep Node CLIs + JSONL/OTel Artifacts)**
    - _Pros:_ Zero new npm/pip dependencies, every deterministic component (`select-affected-tests`, `mutation-check`, `orchestrator-metrics`, `orchestrator-memory`, `gc-hygiene`, `eval-harness`) is independently runnable in CLI/CI and unit-testable via `tests/api/infra/`, while `scripts/qa-orchestrator.py` composes them cleanly via `subprocess.run`.
    - _Cons:_ No live distributed web dashboard (mitigated by CLI reports + OTel-compatible `trace.json` export).
- **Option B (Rejected): Monolithic Python-only rewrite or external LangGraph/Temporal server**
    - _Why rejected:_ Adds heavy runtime/daemon dependencies, cannot leverage TypeScript Compiler API / Zod runtime for schema mutation checks, and breaks zero-setup local developer UX.
- **10x Change-Cost & Negative Constraints:**
    - All harness eval cases live in a declarative catalog inside `scripts/eval-harness.mjs` (adding a new anti-cheat eval case = 1 array entry).
    - NEVER weaken `scripts/audit-tests.mjs`, `verify-diff.mjs`, or `tests/api/infra/guardrails.positive.api.spec.ts`.
    - NEVER allow `qa-orchestrator.py` to execute commands targeting `TEST_ENV=prod` / `--env=prod`.

## Tasks & Dependency Graph

### T1: Heuristic Test Selector & `--repeat-each` Runner Support `[parallel]`

- **Files:**
    - Create: `scripts/select-affected-tests.mjs`
    - Modify: `scripts/run-tests.mjs`
- [x] Add `--repeat-each=<N>` flag support to `scripts/run-tests.mjs` (Playwright targets, bounded 1..5).
- [x] Create `scripts/select-affected-tests.mjs` that inspects git changed/untracked specs (or `--files` / `--base`), classifies API/Web vs Mobile/E2E, checks `--repeat-each`, and outputs deterministic JSON/CLI run commands.
- [x] Verify via: `node scripts/select-affected-tests.mjs --json`

### T2: Behavioral Mutation / Fault-Seeding Gate `[parallel]`

- **Files:**
    - Create: `scripts/mutation-check.ts`
- [x] Create `scripts/mutation-check.ts` supporting `--changed` (git diff), `--all-schemas`, or explicit file paths, executing deterministic adversarial mutant payloads against exported Zod schemas (`{}`, `null`, wrong primitive, type-poisoned fields, `NaN`) and failing if any mutant survives.
- [x] Verify via: `npx tsx scripts/mutation-check.ts --all-schemas`

### T3: Observability Metrics, Closed-Loop Memory & GC Hygiene CLIs `[parallel]`

- **Files:**
    - Create: `scripts/orchestrator-metrics.mjs`
    - Create: `scripts/orchestrator-memory.mjs`
    - Create: `scripts/gc-hygiene.mjs`
- [x] Create `scripts/orchestrator-metrics.mjs` parsing `logs/orchestrator-runs.jsonl` and printing fleet KPIs (runs, pass@1, overall pass rate, avg rounds, phase p50/p95 latencies, top failure/blocker categories, `--json`).
- [x] Create `scripts/orchestrator-memory.mjs` synthesizing top recurring reviewer blockers from `logs/orchestrator-runs.jsonl` + active flaky/quarantined tests from `logs/flake-history.json` into `logs/orchestrator-memory.json` and compact prompt brief (`--brief`).
- [x] Create `scripts/gc-hygiene.mjs` checking stale/fully-completed active plans, stale OpenAPI cache, orphaned temp folders, and unresolved quarantined flakes (`--json`, `--strict`).
- [x] Verify via: `node scripts/orchestrator-metrics.mjs && node scripts/orchestrator-memory.mjs --brief && node scripts/gc-hygiene.mjs`

### T4: Offline Harness Eval Suite & Live LLM Eval Workflow `[depends: T1, T2, T3]`

- **Files:**
    - Create: `scripts/eval-harness.mjs`
    - Create: `scripts/eval-agents.py`
- [x] Create `scripts/eval-harness.mjs` with a declarative catalog of poisoned specs, poisoned plans, poisoned Perplexity queries, prod-mutation attempts, and orchestrator helper checks (path-claim overlap, Two-Strike signature hashing, prod command guard, smart diff budgeting) — exits non-zero if any gate fails to catch a trap.
- [x] Create `scripts/eval-agents.py` (`run_workflow` script) for on-demand live evaluation of `Grounding Critic` (must return `NO_GO` on fabricated endpoint) and `qa-reviewer` (must return `FAIL` on subtly cheated diff).
- [x] Verify via: `node scripts/eval-harness.mjs && python3 -m py_compile scripts/eval-agents.py`

### T5: Enterprise Upgrade of `scripts/qa-orchestrator.py` (v2) `[depends: T1, T2, T3]`

- **Files:**
    - Create: `scripts/orchestrator_core.py`
    - Modify: `scripts/qa-orchestrator.py`
- [x] Create `scripts/orchestrator_core.py` with pure, unit-testable enterprise orchestration primitives (path-claim overlap validator, Two-Strike failure normalizer/hasher, prod/destructive command policy guard, zero-truncation smart diff manifest packager, pre/post read-only workspace digest verifier, atomic JSON checkpoint/resume state manager, OTel-compatible span recorder, JSONL ledger writer, and signed Evidence Bundle generator).
- [x] Upgrade `scripts/qa-orchestrator.py` to load `scripts/orchestrator_core.py` via `importlib.util.spec_from_file_location` and wire all 8 enterprise pillars cleanly (`workspace_mode`, `parallel_tasks`, `auto_rollback`, `resume_run_id`, `rotate_context`, `max_wall_seconds`, heuristic `select-affected-tests.mjs` + `flakes:record`, `mutation-check.mjs`, `--plan` in `verify-diff.mjs`, closed-loop memory brief, `perplexity_search`, `<UNTRUSTED_DATA>` framing, read-only digest checks, telemetry & Evidence Bundle).
- [x] Verify via: `python3 -m py_compile scripts/orchestrator_core.py && python3 -c "import ast; compile(open('scripts/qa-orchestrator.py').read(), 'scripts/qa-orchestrator.py', 'exec', ast.PyCF_ALLOW_TOP_LEVEL_AWAIT)"`

### T6: Wire `package.json`, CI Merge Gate & Project Docs `[depends: T4, T5]`

- **Files:**
    - Modify: `package.json`
    - Modify: `.github/workflows/ci.yml`
    - Modify: `AGENTS.md`
- [x] Add npm scripts: `test:mutation`, `eval:harness`, `report:orchestrator`, `memory:brief`, `gc:check`, `tests:affected`.
- [x] Enable `pull_request` and `push` (`main`, `master`) triggers + weekly scheduled hygiene trigger in `.github/workflows/ci.yml`, adding `npm run eval:harness`, `npm run test:mutation`, and advisory `npm run gc:check`.
- [x] Update `AGENTS.md` concisely with the v2 orchestrator gates and commands.
- [x] Verify via: `npm run eval:harness && npm run test:mutation && npm run gc:check`

### T7: Infra Invariant Tests, Registry/Wiki Sync & Full Verification `[depends: T5, T6]`

- **Files:**
    - Create: `tests/api/infra/orchestrator-v2.positive.api.spec.ts`
    - Modify: `tests/api/infra/README.md`
- **Test IDs & Tags:** `[API-INFRA-008]`..`[API-INFRA-013]` `@ds_api @smoke @positive @prod_safe`
- [x] Add invariant tests covering: (1) `select-affected-tests.mjs` heuristic routing, (2) `mutation-check.mjs` catching intentionally weakened schema, (3) `orchestrator-metrics.mjs` & `orchestrator-memory.mjs` ledger/brief synthesis, (4) `gc-hygiene.mjs` detection, (5) `eval-harness.mjs` full pass, and (6) `qa-orchestrator.py` pure-logic checks (path-claim overlap, Two-Strike hash, prod guard, smart diff manifest, read-only digest violation).
- [x] Update `tests/api/infra/README.md` with new commands and coverage rows.
- [x] Run `npm run registry:sync && npm run wiki:sync && npm run repo:map && npm run verify && npm run test:infra`.
- [x] Run `node .agents/skills/zero-trust-review/scripts/verify-diff.mjs --plan plans/active/2026-12-01-enterprise-orchestrator-v2.md`.
- [x] Spawn independent adversarial `qa-reviewer` subagent and resolve any blockers before sign-off.

## Review Focus (Top Failure Modes)

1. **`run_workflow` Compatibility Break:** `scripts/qa-orchestrator.py` uses top-level `await` (required by `run_workflow` runner) — importing it directly via plain `python3` would fail with `SyntaxError` on top-level `await`, so keep pure helper logic in a clean testable module `scripts/orchestrator_core.py` (Wait: note `run-workflow/SKILL.md` says "Local modules are not importable" by default unless `sys.path.insert(0, str(Path(__file__).resolve().parent))` is used or helpers are tested via a small extracted JS/Python helper or AST-safe runner!). We MUST handle `sys.path` or verify `python3 -m py_compile` carefully!
2. **Rollback Destroying User Work:** `auto_rollback` must NEVER delete pre-existing dirty files or run `git reset --hard` blindly — only restore files touched by the run when workspace started clean, and always preserve a recovery patch in `logs/orchestrator/<run_id>/`.
3. **Mutation Check Leaving Mutated Code Behind:** Schema mutation checks must run purely in-memory against imported Zod schemas (zero source file mutations on disk) so crashes can never corrupt the repo.
4. **Playwright Spec Auto-Run Hanging or Hitting `prod`:** Heuristic test selection MUST force `TEST_ENV=dev`, exclude `@mutating` if env is not `dev`, bound `--repeat-each` to `1..5`, and skip gracefully with explicit status if `.env.dev` is missing in offline/CI contexts.
5. **ESLint / Prettier / Registry Drift:** All new `.mjs` and `.ts` files must obey `eslint.config.mjs`, Prettier, path aliases, unique `[API-INFRA-NNN]` IDs, and synced `registry`/`wiki`/`repo-map`.

## Findings & Discovered Weak Spots

- **Adversarial `qa-reviewer` Round 1** caught 6 real blockers and 8 issues (including `shlex.quote` vs `json.dumps` in `shell=True`, `extra_test_cmd` operator-precedence gate bypass, `HEAD`/staged-index read-only digest gap, `flake-history.json` `entry.runs` vs `entry.history` contract mismatch, `resume_run_id` traversal & lost `last_feedback`, and CI vacuous loop in `[API-INFRA-008]`). All 20 findings were fixed and verified in **Round 2 (`VERDICT: PASS`, 0 blockers, 0 issues)**.
- **Final Verification Evidence:** `npm run verify` PASS, `npm run test:mutation` PASS (69 schemas, 507/507 mutants killed = 100%), `npm run eval:harness` PASS (11/11 = 100%), `npm run test:infra` PASS (13/13), `verify-diff.mjs --plan` PASS (24/24 checkboxes done, 0 blockers).
