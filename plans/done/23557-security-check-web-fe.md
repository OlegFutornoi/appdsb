# DS Security Check Web FE Coverage (`#23557`)

> **Source of Truth:** Redmine [#23557](https://redmine.eco-n-tech.co.uk/issues/23557) (linked BE: [#23556](https://redmine.eco-n-tech.co.uk/issues/23556))
> **Branch:** `issues-23557`
> **Evidence:** `evidence: N/A` (interactive execution verified live on dev + independent `qa-reviewer`)
> **Standards:** `config/qa-test-standards.json`, `config/qa-anti-patterns.json`
> **Target Layers:**
>
> - CRM Web UI (`tests/web/ds/crm/pages/CompanySecurityPage.ts`, `tests/web/ds/crm/specs/company-security/`)
> - HR Business Web UI (`tests/web/ds/hr/pages/HrOrderSecurityPage.ts`, `tests/web/ds/hr/specs/order-security/`)

## Scope & Live Verification Summary (2026-12-09)

- **Delivered by FE on `dev` (Journal #125648):**
    1. **CRM Company Detail (`/companies/{id}`) & Create Company Form:** Security block (`Служба безпеки`) with «Редагувати» button, `security_name`, `security_contact`, checkbox `Обовʼязкова перевірка кандидатів службою безпеки`, saving via `PATCH /api/v1/companies/company/{id}/` (`multipart/form-data`); checkbox also added to Create Company form.
    2. **HR Business Portal (`BUSINESS_WEB_URL`, Create Order Step 2):** `#is_security_check_required` checkbox + `#security_name` + `#security_contact` prefilled from `GET /api/v1/companies/company/external/{hrUserId}/`, editable per order.
- **Out of Scope (Non-Goal):** Item 4 (Mobile iOS app 60-hour warning & shield icon) is native iOS, not part of Web FE delivery; backend `#23556` is already covered in `tests/api/ds/security-check/`.

## Ordered Execution Checklist

- [x] Create branch `issues-23557`, fetch Redmine `#23557`, and probe live CRM Company Security & HR Order Step 2 DOM on `dev`.
- [x] Add `requireDsHrWebEnv()` to `config/env.ts` and create Page Objects `CompanySecurityPage.ts` & `HrOrderSecurityPage.ts`.
- [x] Create CRM Web specs (`tests/web/ds/crm/specs/company-security/`):
    - `[CRM-SECCHECK-001]` (`@ds_crm @mutating @smoke @regression @positive @orders`): Edit company security fields (enable checkbox + set name/contact -> `PATCH` 200), verify reload & API persistence, toggle checkbox off preserving contacts, verify Create Company form checkbox; restore original snapshot in `finally`.
    - `[CRM-SECCHECK-002]` (`@ds_crm @prod_safe @regression @negative @security @orders`): Unauthenticated `/companies/{id}` redirect to `/login` + authenticated `Скасувати` discards edits with `0` `PATCH` requests fired (omits `@prod` until Release V23 deploys `#23557` to prod).
    - `[CRM-SECCHECK-003]` (`@ds_crm @mutating @smoke @regression @positive @orders`, Hybrid API+UI): Seed company security check + unverified contractor + HR order via API, approve order on CRM Moderation UI (`/orders`), apply contractor via API (`security_check`), verify on `/activeOrders` UI that `На перевірці СБ` is shown and main `Підтвердити` is disabled, confirm Security Check in UI (`POST confirm-security-check` 200), verify main `Підтвердити` unlocks and backend status transitions; full API cleanup in `finally` (`OrderSecurityModerationPage.ts`, live `dev`: 1/1 passed in 41.7s).
- [x] Codify Hybrid API+UI Testing Pattern (`WEB_HYBRID_API_UI_PATTERN`) in `config/qa-test-standards.json`, `.agents/rules/mobile-aqa.md`, `.agents/agents/admin-api-qa.md`, and `docs/adr/ADR-002-api-first-seeding-and-cleanup.md`.
- [x] Create HR Web specs (`tests/web/ds/hr/specs/order-security/`):
    - `[HR-SECCHECK-001]` (`@ds_hr @mutating @smoke @regression @positive @orders`): Seed known company security settings via API, log in to HR Web via Phone/OTP, open Create Order Step 2, verify `GET /companies/company/external/{hrUserId}/` prefills `#is_security_check_required`, `#security_name`, `#security_contact`, verify per-order toggle & override inputs; restore snapshot in `finally`.
    - `[HR-SECCHECK-002]` (`@ds_hr @prod_safe @regression @negative @security @orders`): Unauthenticated `/workspace` redirects to `/login` with zero security contact leaks + read-only Step 2 prefill parity against live bootstrap API (omits `@prod` until Release V23 deploys `#23557` to prod).
- [x] Run `npm run format && npm run registry:sync && npm run wiki:sync && npm run repo:map && npm run verify && npm run test:infra` and execute live suites on `dev` (`company-security`: 2/2 passed in 22.9s; `order-security`: 2/2 passed in 19.7s).
- [x] Run mandatory independent `qa-reviewer` audit, resolve any Blocker/Major findings, promote any new anti-patterns, and re-verify:
    - Fixed Blocker #1 (synchronous `page.on('response')` status guard in `HrOrderSecurityPage`), Major #2 (scoped Create Company checkbox), Major #3 (`Скасувати` UI reset assertion in `[CRM-SECCHECK-002]`), Major #4 (atomic `setChecked()` + visibility checks), and broadened `/v1/` runtime guards.
    - Promoted `AP-009` (`NO_ASYNC_PAGE_EVENT_LISTENER`) to `config/qa-anti-patterns.json`, `.agents/agents/admin-api-qa.md`, and `scripts/audit-tests.mjs` (20 AST rules).
    - Re-verified live on `dev`: CRM `company-security` (`2/2`, 24.7s), HR `order-security` (`2/2`, 17.1s), `npm run verify` & `npm run test:infra` (`14/14`).
