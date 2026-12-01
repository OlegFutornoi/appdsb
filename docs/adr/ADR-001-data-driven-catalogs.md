# ADR-001: Data-Driven Catalogs (Single Source of Truth) over Hardcoded Cases

- **Status:** Accepted
- **Context:** When testing large sets of similar entities (e.g., 100 analytics events, role/permission matrices, BVA validation rows), AI agents default to hardcoding every case inline inside `*.spec.ts`, creating O(N) maintenance cost and drift.

## Decision

Apply the **Rule of Three**: whenever a feature has **3 or more similar entities/cases**, define a typed **Single Source of Truth** (catalog/schema in `shared/`) and drive specs declaratively via parameterized loops (`for` / `forEach`) so adding the 101st entity requires editing **1 place** (O(1) change cost).

## Negative Constraints (What NOT to Do)

- DO NOT hardcode 10+ repetitive `test()` / `it()` blocks inline in `*.spec.ts` when only input data or expected payloads differ.
- DO NOT duplicate event names, role matrices, or payload schemas across multiple spec files.

## Mechanical Enforcement

- `zero-trust-planning/scripts/verify-plan.mjs` — requires `Architectural Trade-offs` with 2+ options in `FULL` plans.
- `zero-trust-review/scripts/verify-diff.mjs` — flags `issue(scalability)` when a changed spec file has ≥12 static top-level `test()` / `it()` calls.
