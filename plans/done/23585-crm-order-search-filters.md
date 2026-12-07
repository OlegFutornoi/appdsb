# CRM Order Search + Filters Regression & Canonical Big Tech QA Standard

> **Source of Truth:** Redmine [#23585](https://redmine.eco-n-tech.co.uk/issues/23585) (related: [#23536](https://redmine.eco-n-tech.co.uk/issues/23536), [#23538](https://redmine.eco-n-tech.co.uk/issues/23538))
> **Branch:** `issues-23585`
> **Evidence:** `evidence: N/A` (interactive execution verified live on dev & prod + independent `qa-reviewer`)
> **Target Layers:** Canonical QA Standards (`config/qa-test-standards.json`), Backend API (`tests/api/ds/order-search/`), CRM Web UI (`tests/web/ds/crm/specs/order-search/` + `ActiveOrdersPage.ts`)

## Live Triage Summary (2026-12-07)

- **Root cause confirmed:** On `prod`, order `2026-0929065541:4083ed8b` (`Комплектувальник-пакувальник`, `01.10–29.11`) has `status=cancelled` with `is_open=true`. Querying `GET /v1/orders/order/?search=авр&is_open=true` without `status=active` returns 82 orders including `cancelled`/`paused`/`archived`; adding `status=active` returns only 4 `active` orders.
- **Current live state (`dev`, `staging`, `prod`):** Frontend now sends `status=...` together with `is_open=true&search=...` across default `Активні`, `На паузі`, `Архівні`, multi-status, `Сьогодні` date filter, chip removal, and `Очистити всі`. Bug is **not currently reproducing**, but many non-active orders still carry `is_open=true` in DB, making regression risk high.
- **Coverage gap (closed):** Added `#23585` API status/is_open isolation, multi-status, date-range, and API4/BVA coverage to `tests/api/ds/order-search/`, plus full Playwright CRM Web UI coverage in `tests/web/ds/crm/specs/order-search/`.

## Ordered Execution Checklist

- [x] Research Big Tech API/Web QA coverage standards (Google, Stripe, OWASP API Top 10 2023, Playwright) and inspect live `dev`/`staging`/`prod` behavior.
- [x] Create dedicated git branch `issues-23585` and author this plan in `plans/active/23585-crm-order-search-filters.md`.
- [x] Create canonical machine-readable QA standard `config/qa-test-standards.json` (API + Web mandatory test categories, OWASP API Top 10 matrix, search/filter invariants, BVA matrix, anti-patterns) and wire it into `AGENTS.md`, `.agents/agents/qa-planner.md`, `.agents/skills/api-test-author/SKILL.md`, and `.agents/skills/qa-reviewer/SKILL.md`.
- [x] Support repeated array query params (`status: ['active', 'paused']`) in `shared/api/httpClient.ts` and `shared/api/common/ordersApi.ts`.
- [x] Extend `tests/api/ds/order-search/` (positive + negative) for `#23585`:
    - `[API-ORDERSEARCH-007]` (`@prod @prod_safe @regression @positive`): Combined `search + is_open=true + status` (`active`, `paused`, `archived`), multi-status (`active`+`paused`), and `date_end_from`/`date_end_to` strict AND precision & recall.
    - `[API-ORDERSEARCH-008]` (`@mutating @regression @positive`): Deterministic `#23585` regression guard — seed 3 orders sharing one unique token with `is_open=true` in `active`, `paused`, and `cancelled` statuses; prove strict per-status isolation and baseline `is_open=true` behavior.
    - `[API-ORDERSEARCH-009]` (`@prod @prod_safe @regression @negative @boundary`): Invalid `status` enum (strict zero-result/400 guard), invalid `is_open` boolean, `API4:2023` `limit=0`/`limit=10000` resource bounds, malformed/inverted/future `date_end_from`/`date_end_to` combined with `search`.
- [x] Extend `tests/web/ds/crm/pages/ActiveOrdersPage.ts` with user-facing filter & search methods (no `waitForTimeout`, network + DOM parity assertions) and create `tests/web/ds/crm/specs/order-search/`:
    - `order-search.positive.web.spec.ts` (`[CRM-ORDERSEARCH-001]`, `[CRM-ORDERSEARCH-002]`, `[CRM-ORDERSEARCH-003]`)
    - `order-search.negative.web.spec.ts` (`[CRM-ORDERSEARCH-004]`)
    - `README.md` with Run Commands table first + coverage summary.
- [x] Run `npm run format && npm run registry:sync && npm run wiki:sync && npm run repo:map && npm run verify && npm run test:infra` and execute live tests on `dev` and `@prod_safe` on `prod`.
- [x] Run independent adversarial Code Review (`qa-reviewer` subagent) against `config/qa-test-standards.json` and 5-axis rubric; fix all 5 Major findings (DOM empty-state assertion, chip-sync assertions, popover hide sync, API4/BVA + invalid-status strictness, plan closure) and re-verify.

## Verification Evidence

- Static gates: `npm run verify` (typecheck, lint, format:check, imports:check, audit:tests, registry:check, wiki:check, repo:map:check) + `npm run test:infra` (14/14).
- Live `dev`: `tests/api/ds/order-search` (9/9 PASS), `tests/web/ds/crm/specs/order-search` (4/4 PASS).
- Live `prod` (`@prod_safe`): `tests/api/ds/order-search` (6/6 PASS), `tests/web/ds/crm/specs/order-search` (3/3 PASS).
