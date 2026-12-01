# ADR-003: Mechanical Rules Over Prose Bloat

- **Status:** Accepted
- **Context:** Adding endless prose rules to prompts/skills increases token consumption and still gets ignored by LLMs under context pressure.

## Decision

Whenever an agent makes a recurring mistake, encode the fix as a **deterministic check** (AST rule, ESLint rule, or verifier script) instead of adding long narrative instructions. Keep skill files concise and single-purpose.

## Negative Constraints (What NOT to Do)

- DO NOT duplicate rules across multiple `SKILL.md` files.
- DO NOT rely on an author agent's self-report ("tests pass", "followed plan") without running deterministic gates.

## Mechanical Enforcement

- `scripts/audit-tests.mjs` (`npm run audit:tests`)
- `.agents/skills/zero-trust-planning/scripts/verify-plan.mjs`
- `.agents/skills/zero-trust-review/scripts/verify-diff.mjs`
- `eslint.config.mjs` (`--max-warnings=0`)
