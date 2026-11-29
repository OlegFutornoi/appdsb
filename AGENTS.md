# APPDS — Agent Orchestration & Stage Routing

This repository uses a stage-based QA workflow. Activate **only** the agent role and skills required for the current stage to keep context lean.

| Stage                         | Agent Role                                     | Required Skills (`.agents/skills/`)                                                                                                           | Primary Scope                                            |
| ----------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| **1. Plan**                   | [qa-planner](.agents/agents/qa-planner.md)     | `writing-plans`                                                                                                                               | `plans/active/`                                          |
| **2A. Mobile iOS (DS / DSB)** | [mobile-qa](.agents/agents/mobile-qa.md)       | `mobile-test-author`, `executing-plans`, `verification-before-completion`                                                                     | `tests/mobile/`, `shared/helpers/`                       |
| **2B. API / CRM / HR Web**    | [admin-api-qa](.agents/agents/admin-api-qa.md) | `api-test-author`, `api-security-testing`, `playwright-cli`, `playwright-best-practices`, `executing-plans`, `verification-before-completion` | `shared/api/`, `shared/web/`, `tests/api/`, `tests/web/` |
| **3. Debug Failures**         | Active Author Agent                            | `systematic-debugging`, `verification-before-completion`                                                                                      | `logs/`, `dumps/`, `allure-results/`                     |
| **4. Code Review**            | [qa-reviewer](.agents/agents/qa-reviewer.md)   | `qa-reviewer`, `playwright-best-practices`, `verification-before-completion`                                                                  | All changed files + `lint` / `typecheck`                 |
| **5. Commit**                 | Active Agent                                   | `git-commit`                                                                                                                                  | Secret scan, `lint`, `typecheck`, commit                 |

## Project Standards

- All stages MUST follow [.agents/rules/mobile-aqa.md](.agents/rules/mobile-aqa.md) and [.agents/rules/coding-guardrails.md](.agents/rules/coding-guardrails.md).
- **Plan-as-Source-of-Truth & Checkbox Tracking:** Active work lives in `plans/active/*.md` written in **concise, structured English** (for token efficiency) with ordered checkboxes (`- [ ]`). Planners keep all context, decisions, and updates inside the plan file (short summaries in chat). Coding agents MUST mark each completed step `[x]` in the active plan immediately after verification and record findings there so work can resume cleanly after any interruption.
- **Feature `README.md` & Auto-Generated `wiki/`:** Every test feature folder containing `*.spec.ts` MUST include a concise `README.md` (Run Commands table first, then short coverage summary). Coding agents MUST run `npm run wiki:sync` after adding/updating specs so `wiki/` stays synced.
