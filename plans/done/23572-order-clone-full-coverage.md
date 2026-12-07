# Order Clone (`#23572`) Full Big Tech QA Coverage (API + CRM Web UI)

> **Source of Truth:** Redmine [#23572](https://redmine.eco-n-tech.co.uk/issues/23572) (`POST /v1/orders/order/{id}/clone/` preserves `is_open`)
> **Branch:** `issues-23572`
> **Evidence:** `evidence: N/A` (interactive execution verified live on dev & prod + independent `qa-reviewer`)
> **Standard:** `config/qa-test-standards.json`
> **Target Layers:** Backend API (`tests/api/ds/order-clone/`), CRM Web UI (`tests/web/ds/crm/pages/ActiveOrdersPage.ts` + `tests/web/ds/crm/specs/order-clone/`)

## Live Triage Summary (2026-12-07)

- **`dev`:** Fixed — `tests/api/ds/order-clone` passes 7/7 and `tests/web/ds/crm/specs/order-clone` passes 2/2.
- **`staging`:** Fix not yet deployed — `[API-CLONE-001]` fails with `Expected: true, Received: false` (re-run after deploy to `stage`).
- **Coverage gaps (closed):** Added `#23572` URL traceability, full business field preservation assertions (`name`, `client`, `category`, `addresses`, `hourly_rate`, `shifts`), active/paused source cloning (`[API-CLONE-006]`), malformed JWT (`API2:2023`), OWASP `API3:2023` Mass Assignment (`[API-CLONE-007]`), safety-net cleanup on BFLA probe (`[API-CLONE-004]`), and CRM Web UI «Клонувати» specs (`[CRM-CLONE-001]`, `[CRM-CLONE-002]`).
- **N/A P0 categories:** `API_SEARCH_FILTER_INVARIANTS`, `API1:2023` (CRM-wide action covered by BFLA `API5`), `API4:2023` (non-paginated mutation), `API8:2023` (no free-text filter params), `WEB_FILTER_SEARCH_MATRIX` / `WEB_DETERMINISTIC_REGRESSION_GUARD` (covered in `tests/web/ds/crm/specs/order-search/`).

## Ordered Execution Checklist

- [x] Create git branch `issues-23572` and probe live CRM Web UI «Клонувати» button flow on `dev` (`POST /v1/orders/order/{id}/clone/` -> `201 {"id": "..."}`).
- [x] Upgrade `tests/api/ds/order-clone/` (`[API-CLONE-001]`, `[API-CLONE-003]`, `[API-CLONE-004]`, `[API-CLONE-006]`, `[API-CLONE-007]`, `README.md`, `#23572` URLs).
- [x] Extend `tests/web/ds/crm/pages/ActiveOrdersPage.ts` (`cloneOrderButton`, `assertCloneButtonVisible()`, `cloneSelectedOrderAndCapture()`) and create `tests/web/ds/crm/specs/order-clone/` (`[CRM-CLONE-001]`, `[CRM-CLONE-002]`, `README.md`).
- [x] Run `npm run format && npm run registry:sync && npm run wiki:sync && npm run repo:map && npm run verify && npm run test:infra` and execute live tests on `dev` (7/7 API, 2/2 Web) and `@prod_safe` on `prod` (3/3 API, 1/1 Web).
- [x] Run independent `qa-reviewer` audit against `config/qa-test-standards.json`, resolve all 3 Major findings (deduplicate `assertCloneButtonVisible`, non-empty `hourly_rate` guard in `CRM-CLONE-001`, safety-net cleanup in `API-CLONE-004`), and re-verify.
