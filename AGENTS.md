# APPDS — Agent Orchestration & Stage Routing

This repository uses a stage-based QA workflow. Activate **only** the agent role and skills required for the current stage to keep context lean.

| Stage                         | Agent Role                                     | Required Skills (`.agents/skills/`)                                                                                                            | Primary Scope                                              |
| ----------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| **1. Plan**                   | [qa-planner](.agents/agents/qa-planner.md)     | `zero-trust-planning`, `writing-plans`                                                                                                         | `plans/active/`                                            |
| **2A. Mobile iOS (DS / DSB)** | [mobile-qa](.agents/agents/mobile-qa.md)       | `mobile-test-author`, `systematic-debugging`, `verification-before-completion`                                                                 | `tests/mobile/`, `shared/helpers/`                         |
| **2B. Backend & Admin API**   | [admin-api-qa](.agents/agents/admin-api-qa.md) | `api-test-author`, `api-security-testing`, `systematic-debugging`, `verification-before-completion`                                            | `shared/api/`, `tests/api/`                                |
| **2C. CRM & HR Web UI**       | [web-qa](.agents/agents/web-qa.md)             | `web-test-author`, `playwright-cli`, `playwright-trace`, `playwright-best-practices`, `systematic-debugging`, `verification-before-completion` | `tests/web/`, `shared/web/`                                |
| **3. Debug Failures**         | Active Author Agent                            | `systematic-debugging`, `verification-before-completion`                                                                                       | `logs/`, `dumps/`, `allure-results/`                       |
| **4. Code Review**            | [qa-reviewer](.agents/agents/qa-reviewer.md)   | `zero-trust-review`, `qa-reviewer`, `playwright-best-practices`, `verification-before-completion`                                              | Changed code, architecture, correctness, and static checks |
| **5. Commit**                 | Active Agent                                   | `git-commit`                                                                                                                                   | Secret scan, `lint`, `typecheck`, commit                   |
| **6. Redmine QA Report**      | [qa-reporter](.agents/agents/qa-reporter.md)   | `redmine-qa-report`, `redmine-issue`                                                                                                           | PM summary, `TaskVideo/<id>/` media, status & PM assign    |

## Mode Triggers (`task` vs `feat`)

- **`task` prefix OR Redmine/ticket URL → `FULL` mode:** Immediately run Stage 1 (`qa-planner` → branch `task-<id>` → `plans/active/task-<id>/plan.md` → `verify-plan.mjs` → 1–2 sentence Ukrainian reply with plan link awaiting approval). On approval, run `run_workflow` with [scripts/qa-orchestrator.py](scripts/qa-orchestrator.py) (`repeat_each=1`, `run_mutation_check=False`, `skip_review=True`), report concise verdict (**implemented / not implemented** + plan link), and wait for user command. Explicit review requests use Stage 4 directly (static review only).
- **`feat` prefix → `LITE` mode:** Fast track for small/isolated tweaks (short plan or direct edit + `npm run verify` + targeted tests).

## Single Sources of Truth (Do Not Duplicate)

- **Workflow, 5-Part Plan, Ukrainian Chat Brevity & Merge Lifecycle:** [.agents/rules/master-rules.md](.agents/rules/master-rules.md)
- **Architecture, Tag Taxonomy, iOS Locators & Hybrid API+UI:** [.agents/rules/mobile-aqa.md](.agents/rules/mobile-aqa.md)
- **Zero-Defect Coding Guardrails & Safety Invariants:** [.agents/rules/coding-guardrails.md](.agents/rules/coding-guardrails.md)
- **Coverage Matrix, Anti-Patterns & Golden Exemplars:** [config/qa-test-standards.json](config/qa-test-standards.json), [config/qa-anti-patterns.json](config/qa-anti-patterns.json), [docs/golden/README.md](docs/golden/README.md)
- **Token Efficiency:** `.agents/skills/token-efficiency/SKILL.md` (`docs/repo-map.md`, `*.compact.txt`, `npm run run:compact`, `headroom` MCP)

## Harness & Quality CLI Commands

| Command                                                            | Purpose                                                                                          |
| :----------------------------------------------------------------- | :----------------------------------------------------------------------------------------------- |
| `npm run verify`                                                   | Full static gate (`typecheck`, `lint`, `imports`, `audit:tests`, `registry`, `wiki`, `repo:map`) |
| `npm run test:infra`                                               | Framework & orchestrator invariant tests                                                         |
| `npm run done -- --spec=<spec> --env=dev`                          | Single Definition-of-Done gate (format, sync, verify, infra, `test:prove`)                       |
| `npm run scaffold:spec`                                            | Generate compliant feature skeleton (positive/negative, `support/`, README)                      |
| `npm run doctor:harness -- --strict`                               | Validate harness config, runtime hooks, agent tools, and hygiene                                 |
| `npm run eval:harness`                                             | Offline adversarial harness & AST-auditor benchmark                                              |
| `npm run test:mutation`                                            | Zod schema fault-seeding mutation gate                                                           |
| `npm run report:orchestrator` / `npm run memory:brief`             | Orchestrator Pass@1 telemetry & closed-loop memory brief                                         |
| `npm run gc:check` / `npm run wiki:sync` / `npm run registry:sync` | Hygiene check, wiki sync, and test registry sync                                                 |

## Closed-Loop Review Rule

Whenever `qa-reviewer` finds an architectural/systemic flaw or recurring defect (`>= 2` times, or `1` critical leak/prod-mutation/false-green/architecture flaw), it MUST: (1) add `AP-NNN` to `config/qa-anti-patterns.json`, (2) coach the responsible authoring agent/skill, (3) verify current library practices via `context7` / `perplexity` MCP when relevant, and (4) promote it into a mechanical rule (ESLint → `scripts/audit-tests.mjs`) + `eval:harness` trap.
