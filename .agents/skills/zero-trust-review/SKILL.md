---
name: zero-trust-review
description: Two-stage, adversarial, zero-trust code review discipline with mechanical diff auditing (blast-radius triage, spec-vs-diff compliance, AST test-strength checks, and Conventional Comments). Use before committing, opening a PR, or approving any author agent's work.
---

# Zero-Trust Code Review (APPDS)

A standalone review discipline combining **Google Two-Stage Review (Spec Compliance → Code Quality)**, **Meta Blast-Radius Triage**, **Stacked Diffs**, **Anthropic Fresh-Context Adversarial Review**, **AST Test-Strength Checks**, and **Conventional Comments**.

> **Core Rule:** Never trust an author's summary ("all tests pass", "implemented as planned"). Inspect the real `git diff`, run the mechanical verifier first, and separate **Spec Compliance** from **Code Quality**. Use source inspection and static checks only. The user handles test execution.

---

## Step 0: Run the Mechanical Diff Gate First (Mandatory)

Before reading line-by-line, run the deterministic diff auditor:

```bash
# Basic diff audit (staged + unstaged + untracked changes)
node .agents/skills/zero-trust-review/scripts/verify-diff.mjs

# With Spec-vs-Diff compliance against an active plan
node .agents/skills/zero-trust-review/scripts/verify-diff.mjs --plan plans/active/<plan-file>.md

# Against a git base ref (e.g. main)
node .agents/skills/zero-trust-review/scripts/verify-diff.mjs --base main --plan plans/active/<plan-file>.md
```

### What `verify-diff.mjs` Enforces Mechanically
1. **Blast-Radius & Risk Triage:**
   - `HIGH_RISK` (`shared/`, `config/`, `scripts/`, `package.json`, `eslint.config.mjs`, `.github/`) → requires `npm run verify` and inspection of callers and backward compatibility.
   - `MEDIUM_RISK` (`screens/`, `pages/`, `tests/e2e/`) → requires selector/stability audit + `npm run verify`.
   - `LOW_RISK` (isolated `tests/api/`, `tests/web/`, `tests/mobile/.../specs/`) → standard two-stage review + `npm run verify`.
2. **Stacked-Diff Size Check:** Flags oversized diffs (> 10 code files or > 600 changed lines) so large work gets split into reviewable vertical slices.
3. **Spec-vs-Diff Compliance (`--plan`):** Flags **unplanned code files** (scope creep) and tracks plan `- [x]` vs `- [ ]` completion.
4. **AST Test-Strength, Anti-Masking & Secret Checks (on changed files & git diff):**
   - `blocker(test-strength)`: `test()` / `it()` blocks with **zero assertions** ("hollow green tests").
   - `blocker(masking)`: removed `expect()`/`assert*()` lines without matching replacement, newly added `eslint-disable` comments, newly added `test.skip`/`test.fixme`/`test.fail`, increased `timeout`/`retries`, or weakened gate/config/baseline files (`eslint.config.mjs`, `scripts/audit-tests.mjs`, `config/spec-content-baseline.json`, `.github/workflows/`).
   - `blocker(debug)`: leftover `.only(` or `debugger`.
   - `blocker(error-handling)`: empty `catch {}` blocks that swallow failures.
   - `issue(test-strength)`: conditional `expect(...)` hidden inside an `if (...)` without an `else` branch.
   - `blocker(security)`: hardcoded secrets, Bearer tokens, JWTs, or private keys in changed files.

If `verify-diff.mjs` exits `1`, **do NOT approve**. Fix all `blocker(...)` items first.

---

## Stage 1: Spec Compliance Review (Ignore Code Style Here)

Compare the real `git diff` against the active plan (`plans/active/*.md`) and/or Redmine ticket:

1. **Completeness:** Is every planned task, test ID (`[PREFIX-FEATURE-NNN]`), and negative/boundary case actually implemented — not skipped or stubbed?
2. **Scope Discipline (`Non-Goals`):** Did the author stay strictly within scope, or did they refactor unrelated files?
3. **Traceability:** If linked to a Redmine issue, does every new/updated spec's `describe` / `test.describe` title include the full issue URL?
4. **Truthful Evidence:** Do the assertions and control flow enforce the requirement? Use existing results as context when supplied and flag behavior that needs runtime confirmation by the user.

> If Stage 1 has any `blocker(spec)`, stop and return to the author before spending time on Stage 2 style polish.

---

## Stage 2: Adversarial Code Quality & Risk Review (Fresh Context)

Inspect the diff and trace callers for architectural boundaries, dependency direction, state consistency, and correctness on success, failure, and boundary paths:

1. **Mutation Mindset ("Would this test fail if the feature broke?"):**
   - Check every new assertion: would a 500 error, wrong field value, missing UI element, or broken auth check actually fail the test?
   - Watch for tautologies (`expect(res.status).toBeLessThan(500)` on a positive test, all-optional Zod schemas, or fallback branches that hide failures).
2. **Isolation & Cleanup:**
   - Are created entities registered in `CleanupRegistry` and cleaned in `afterEach`?
   - Is everything portable across `dev` / `staging` / `prod` via `getEnv()` (no hardcoded URLs, phones, OTPs, or Bundle IDs)?
3. **High-Risk Blast Radius (if `HIGH_RISK`):**
   - Check every caller of modified `shared/` helpers or `config/` files for breaking changes.
4. **Project Static Gates:**
   - Confirm `npm run verify` exits `0` (`typecheck`, `lint`, `format:check`, `imports:check`, `audit:tests`, `registry:check`, `wiki:check`).

---

## Mandatory Output Format: Conventional Comments

Every review finding MUST use a machine-readable **Conventional Comment** prefix so both humans and author agents know what blocks merge vs what is optional:

| Prefix | Meaning | Blocks Merge? |
| :--- | :--- | :--- |
| `blocker(spec):` | Missing requirement, broken contract, or scope violation | **YES** |
| `blocker(test-strength):` | Hollow test, tautological assertion, or swallowed failure | **YES** |
| `blocker(security):` | Secret leak, missing auth/BOLA check, unsafe prod mutation | **YES** |
| `blocker(flake):` | `pause()`/`waitForTimeout()`, race condition, missing cleanup | **YES** |
| `issue(<axis>):` | Concrete bug or maintainability flaw that should be fixed | **YES** |
| `suggestion(<axis>):` | Non-blocking improvement or cleaner pattern | No |
| `nit:` | Minor naming/formatting preference | No |

## Verification Before Reporting & Anti-Noise Rules

- **Verify every finding** against surrounding code and callers before reporting; merge duplicates with the same root cause.
- **Evidence-gated blockers:** Only emit `blocker(...)` with proof (static check output or exact execution path). Without proof, downgrade to `suggestion` or drop.
- **Do not comment on:** linter-enforced style/formatting, hypothetical "just in case" preferences, or untouched code not broken by the diff (if a secret leak exists in untouched code, note it on a separate line outside the verdict).

### Verdict Block (Always End Review With This)

Verdict rules:
- Any `blocker`, blocking `issue`, or failed required static check → **`REQUEST_CHANGES`**.
- Required source, scope information, or static tooling is unavailable → **`BLOCKED`**.
- **`APPROVE`** requires a complete code inspection and passing static checks with no blocking findings. Missing runtime results or unavailable devices do not affect the verdict.

```markdown
### Zero-Trust Review Verdict: `APPROVE` | `REQUEST_CHANGES` | `BLOCKED`
- **Risk Level:** `LOW_RISK` | `MEDIUM_RISK` | `HIGH_RISK`
- **Stage 1 (Spec Compliance):** `PASS` | `FAIL` | `BLOCKED`
- **Stage 2 (Code Quality & Gates):** `PASS` | `FAIL` | `BLOCKED`
- **Blockers:** <count> | **Issues:** <count> | **Suggestions/Nits:** <count>
- **Runtime Verification for the User:** <behavior requiring runtime confirmation, if any>

| Static Check | Exit |
| :--- | :---: |
| `npm run verify` | 0 |
```
