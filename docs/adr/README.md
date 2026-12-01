# Architecture Decision Records (ADRs) — APPDS

Short, machine-readable engineering decisions with explicit **Negative Constraints** (what agents MUST NOT do) and **Mechanical Enforcement** links.

| ID                                                  | Decision                                                                                  | Enforcement                                                                          |
| :-------------------------------------------------- | :---------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------- |
| [ADR-001](ADR-001-data-driven-catalogs.md)          | Data-Driven Catalogs (Single Source of Truth) over hardcoded test cases (`Rule of Three`) | `verify-plan.mjs` (`MISSING_TRADEOFFS`), `verify-diff.mjs` (`issue(scalability)`)    |
| [ADR-002](ADR-002-api-first-seeding-and-cleanup.md) | API-First seeding, `CleanupRegistry` teardown, and runner-level PROD safety               | `config/playwright.config.ts`, `config/wdio.base.conf.ts`, `tests/api/infra/`        |
| [ADR-003](ADR-003-mechanical-rules-over-prose.md)   | Mechanical rules (AST / scripts) over prose bloat                                         | `scripts/audit-tests.mjs`, `verify-plan.mjs`, `verify-diff.mjs`, `eslint.config.mjs` |
