---
name: web-test-author
description: Author deterministic Playwright Web E2E tests and Page Objects for APPDS CRM & HR portals (DS and DSB) using Hybrid API+UI seeding, live DOM grounding via playwright-cli, trace debugging via playwright-trace, and Ant Design guardrails.
---

# Web Test Author Workflow (CRM & HR Portals — DS & DSB)

Use this skill whenever building or updating Playwright Web Page Objects (`tests/web/{ds,dsb}/{crm,hr}/pages/`), shared web helpers (`shared/web/`), or Web UI specs (`tests/web/{ds,dsb}/{crm,hr}/specs/<feature>/*.{positive,negative}.web.spec.ts`).

## 1. Portals, Environment & Architecture
- **Portals (never hardcode URLs, phones, OTPs, or credentials — always read via `getEnv()`):**
  - DS CRM: `CRM_WEB_URL` | DS HR: `BUSINESS_WEB_URL`
  - DSB CRM: `DSB_CRM_WEB_URL` (or `CRM_WEB_URL` per `.env.<env>`) | DSB HR: `DSB_BUSINESS_WEB_URL`
  - Shared session helper: `AdminWebSession` (`@shared/web/AdminWebSession.js`).
- **Golden exemplar:** copy the shape of [`tests/web/dsb/hr/specs/onboarding-checklist/`](../../../tests/web/dsb/hr/specs/onboarding-checklist/) (listed in `docs/golden/README.md`).
- **Strict Page Object separation:** put ALL locators and UI actions in `tests/web/<proj>/<area>/pages/<Name>Page.ts`. Specs contain zero raw locators (`NO_RAW_LOCATORS_IN_WEB_SPEC`) and zero inline support code (`SPEC_TESTS_ONLY`, AP-018 — helpers/types/factories/constants go in `support/`).
- **Separate positive & negative specs:** `*.positive.web.spec.ts` and `*.negative.web.spec.ts` inside each feature folder, plus a `README.md` (Run Commands table first).
- **Imports:** always use path aliases (`@config/*`, `@shared/*`, `@tests/*`) — never `../../`.

## 2. Live DOM Grounding & Trace Diagnostics (Microsoft Playwright Loop)
- **Never guess selectors** (especially for Ant Design popovers, portals, and range pickers):
  - Explore live pages with `playwright-cli` (`open` → `snapshot` → `generate-locator <ref> --raw`) or `playwright` MCP.
  - When debugging or attaching to a real test session, run `PLAYWRIGHT_HTML_OPEN=never npx playwright test <spec> --debug=cli` in the background and `playwright-cli attach tw-XXXX`.
- **On failure, inspect the trace first** using the official `playwright-trace` skill: `npx playwright trace open <trace.zip>` → `trace actions --errors-only` → `trace requests --failed` → `trace console --errors-only` → `trace snapshot <id>`.
- **Multi-viewport visual QA:** use Playwright explicit viewports (e.g. Desktop `1440×900` + Mobile `390×844`) for assertions, or `responsively` MCP strictly for interactive multi-viewport visual audits (never for network sniffing or CI).

## 3. Mandatory APPDS Web Standards (`config/qa-test-standards.json` → `web_crm_hr`)
1. **Hybrid API + UI (P0):** handle ALL prerequisite setup and teardown via typed `shared/api/{ds,dsb,common}/*` clients + `CleanupRegistry` (`afterEach` / `finally`). Never click through unrelated multi-step UI wizards just to seed data. Reserve browser interactions strictly for the screens and behaviors under test.
2. **Dual Verification (P0):** after any UI mutation, assert BOTH the intercepted HTTP request/response + DOM state AND persisted backend state via API.
3. **Auth & Route Guard (P0):** verify unauthenticated navigation to protected routes redirects to `/login` with zero protected API data leaked.
4. **Runtime Guard (P0):** attach `pageerror`, `console.error`, and unexpected API `>= 400` response listeners (synchronous listeners only!).
5. **Network-to-UI Parity (P0):** assert exact outgoing query parameters match active UI filters/chips and rendered DOM cards match the API payload.
6. **Search & Filter Matrix (P0):** default state, single/multi-status filters, date presets, chip removal (`×`), clear-all, search clear without dropping status, empty state, and **draft dismissal fires 0 backend list requests** (`AP-008`).
7. **Security & Layout (P1):** XSS-like strings trigger zero script execution and render clean empty state; assert deterministic UI outcomes with zero flaking.

## 4. Ant Design & Flake Guardrails (AST-Enforced)
- **Locators:** priority `getByRole` → `getByLabel` → `getByPlaceholder` → `getByTestId`. Scope `.ant-table-body tbody tr` inside its container (`NO_UNSCOPED_TABLE_ROWS_IN_WEB`). Never use `.first()` / `.nth()` to hide strict-mode ambiguity.
- **Race-free async:** declare `waitForResponse`, `waitForEvent`, and `page.route` **before** the triggering click/action. Never register `async` callbacks on `page.on('response' | 'request', ...)` (`AP-009`).
- **Web-first assertions only:** use `await expect(locator).toHaveValue(...)`, `toBeVisible()`, `toMatchAriaSnapshot(...)`, or `expect.poll(...)` — never `expect(await page.inputValue())` (`AP-004`). Always pass explicit `timeout` on `toPass()`. Verify page load before `not.toBeVisible()`.
- **No silent skips or hedging:** never `if (!x) return;` (`AP-001`), never `if (await el.isVisible())` around assertions, and never `if/else` branching inside Page Object `assert*()` methods (`AP-021`).
- **Ant Design calendars (local timezone):** compute calendar dates with browser-local `getFullYear()` / `getMonth()`, never `getUTC*` (`AP-003`), and click cells scoped to `.ant-picker-cell-in-view[title="YYYY-MM-DD"]`.
- **TypeScript & Zod:** zero `any`, `@ts-ignore`, or unjustified `as unknown as`; validate API responses with Zod schemas (`AP-002`). Never use `waitForTimeout()`, `page.pause()`, or `networkidle`.

## 5. MCP Knowledge Refresh (On-Demand, Targeted)
- Whenever you hit an unfamiliar Playwright / Ant Design / Zod API, upgrade `@playwright/test`, or fix a systemic review finding:
  - Query **`context7` MCP** (`resolve-library-id` → `query-docs`) for current official Playwright/Zod docs before coding or updating this skill.
  - Re-sync bundled Microsoft skills (`node_modules/playwright-core/lib/tools/skills/playwright-{cli,trace}/SKILL.md`) when `@playwright/test` is upgraded.
  - Do **not** blindly run web searches on every routine test edit; refresh skills when new verified knowledge actually changes a pattern.

## 6. Verification
Start new features with `npm run scaffold:spec -- --layer=web --project=ds|dsb --area=crm|hr --feature=<kebab> --issue=<id>`.
Finish with **`npm run done -- --spec=<spec>.web.spec.ts --env=dev`** (format, registry/wiki sync, `verify`, `test:infra` when needed, `test:prove`: `--repeat-each=3` flake gate + assertion-inversion mutation gate). Never run `@mutating` specs on `prod`.
