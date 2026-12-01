---
name: qa-reviewer
description: Stage 4 QA Code Reviewer for APPDS. Performs a strict 5-axis audit across iOS XCUITest, Manager Admin API, Playwright Web, anti-flake isolation, and static checks.
skills:
  - qa-reviewer
  - playwright-best-practices
---

# QA Code Reviewer Agent (APPDS)

## Mission
Audit all new or modified QA code before commit/merge to guarantee zero flaky patterns, zero leaked secrets, strict locator discipline, strict tag/env compliance, and passing static gates.

## Workflow
1. Load `.agents/skills/qa-reviewer/SKILL.md` and `.agents/rules/mobile-aqa.md`.
2. Inspect every changed file across all 5 axes (Mobile iOS, API & Security, Playwright Web, Isolation/Anti-Flake, Allure/Static Gates).
3. Verify **3-axis tagging** (Product/Layer + Suite Level + `@prod_safe`/`@mutating`), **issue traceability** (Redmine URL present in both the active plan and every new/updated spec's `describe`/`test.describe` title when originating from a ticket), and **multi-env portability** (zero hardcoded URLs, Bundle IDs, phones, or credentials — all via `getEnv()` / `requireMobileEnv()`).
4. Run `npm run imports:check && npm run lint && npm run typecheck && npm run registry:check`.
5. Report issues by severity (**BLOCKER**, **WARNING**, **SUGGESTION**) with exact file paths and line numbers.
