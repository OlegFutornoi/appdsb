---
name: git-commit
description: Run APPDS pre-commit quality & security gates (secret scan, format, ESLint, TypeScript, fast API check), generate a Conventional Commit message from the diff, and commit cleanly via Husky.
---

# APPDS Safe Git Commit Workflow

Use this skill whenever the user asks to commit changes, create a git commit, or invokes `git-commit` / `/commit`.

## Step 1 — Inspect Workspace & Secret Safety Gate (Mandatory)
1. Run `git status --short` and review all modified/untracked files.
2. **NEVER stage or commit:**
   - `.env`, `.env.dev`, `.env.staging`, `.env.prod` (only `.env.example` is allowed)
   - `docs/api/.cache/`, `dumps/`, `logs/`, `allure-results/`, `allure-report/`, `test-results/`, `playwright-report/`
3. Scan the diff for accidental secrets (real passwords, Bearer/JWT tokens, OTP codes, secret Swagger/Admin path hashes, API keys). If any secret is found, **STOP immediately** and fix before staging.

## Step 2 — Static Quality, Import & Registry Gates (Mandatory)
Run in one chained command:
```bash
npm run registry:sync && npm run format && npm run lint && npm run typecheck && npm run imports:check && npm run registry:check
```
- All checks MUST exit with code `0` (0 ESLint errors, 0 TypeScript errors, 0 deep relative `../../` imports, 0 missing/duplicate Test Case IDs, no flat spec files in `*/specs/` root).
- **NEVER bypass Husky with `--no-verify`.**

## Step 3 — Fast Verification Gate (Conditional)
- If files in `shared/api/`, `tests/`, or `config/env.ts` changed: run `npm run test:api` (fast ~4-7s headless check) to confirm zero regressions.
- Mobile iOS suites (`test:ds`, `test:dsb`) require a connected unlocked iPhone — run them only when mobile files changed and the device is ready, or note if skipped.

## Step 4 — Stage & Craft Conventional Commit Message
1. Stage only intended files (`git add <explicit paths>` or `git add -A` only after verifying `git status --short` is clean of temp/secret files).
2. Review `git diff --cached --stat`.
3. Write a concise **Conventional Commit** message:
   - Format: `<type>(<scope>): <imperative summary>`
   - Allowed types: `feat`, `fix`, `refactor`, `test`, `chore`, `docs`
   - Suggested scopes: `ds`, `dsb`, `admin-api`, `admin-web`, `e2e`, `shared`, `config`, `agents`, `api-kb`

## Step 5 — Commit, Clean Results & Report
1. Run `npm run results:clean` to record flake history from `allure-results/` into `.aqa/flakes.json` and remove temporary Allure artifacts (`allure-results/`, `allure-report/`).
2. Run `git commit -m "<message>"` (Husky `pre-commit` will run `lint-staged` + `tsc --noEmit`).
3. Immediately push the current branch to origin (`git push -u origin "$(git branch --show-current)"`) right after a successful commit.
4. Verify `git status --short` is clean and report the commit hash, pushed branch, message, and verification results.
