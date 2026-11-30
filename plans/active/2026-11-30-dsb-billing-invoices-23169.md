# DSB Billing & Invoices (`#23169`) — QA Verification & Automation Plan

> **Source of Truth:** Redmine [#23169](https://redmine.eco-n-tech.co.uk/issues/23169) (`Ready for Stage`, `Release V3`, Target Page: `https://stage-crm-business.dospravy.com.ua/billing`).
> **Status:** `PLANNING — Awaiting Stage Verification & Next-Step Decision`
> **Created:** `2026-11-30` | **Env:** `staging` (DSB Tenant Admin portal + API)

---

## 1. Task Scope & Decision History (From Redmine `#23169`)

- **Core Goal:** Add **Оплати та рахунки / Інвойси** (`/billing`) for DSB Tenant Admins (`DSB_FORA_ADMIN_EMAIL`), showing live current-month active contractor metrics + tiered pricing, tenant billing profile, and monthly immutable snapshots with on-demand PDF **Рахунок (Invoice)** and **Звіт (Report)** downloads.
- **Key Requirement Deltas Agreed in Comments (`journals`):**
    1. **Pricing Tiers (`#123453`, `#123480`):** Moved from FE hardcode to BE-configured tenant tariffs (`GET /api/v1/tenants/billing/`). Whole active contractor count is billed at the single matched tier (`unit_price * active_contractors_count`, NOT progressive brackets).
    2. **Overdue Status (`#123480`):** `"Прострочено"` is deferred to a separate task; BE/FE use only `unpaid` and `paid`.
    3. **Payment Profile (`#123453`, `#123480`, `#124812`, `#124885`, `#124888`):** Editing modal is not wired to BE (read-only display on FE); requisites live in Django Admin (`Tenant -> Billing requisites`), including newly added `Місцезнаходження`, `IBAN`, `Банк` (MR !148, merged `2026-11-30`).
    4. **Snapshot & NBU Rate Timing (`#124743`, `#124812`):** Monthly snapshots, NBU exchange rate, invoice number (per-tenant sequence), and copied requisites/tiers are captured on the **last day of the month at 23:59** (hourly retry + Sentry alert if NBU fails).
    5. **PDF Generation (`#124806`, `#124812`):** PDFs are generated on-the-fly from snapshot data (not persisted in storage). Report embeds the active contractors table (`ПІБ`, `Кількість закритих змін`) instead of an external link. VAT (`VAT_RATE = 20%`) is added on top of net UAH amount.
    6. **RBAC & Isolation (`#124806`):** Strictly Tenant Admin only (`403` for Agent/HR/Contractor; `404` when accessing another tenant's snapshot).

---

## 2. QA Verification Checklist

### A. Django Admin & Tenant Setup (`DSB_DJANGO_ADMIN_URL`)

- [ ] Verify `Billing requisites` fields exist for Tenant (`Name`, `ЄДРПОУ`, `ІПН / статус платника податку`, `Місцезнаходження`, `IBAN`, `Банк`, `E-mail`, `Договір / дата`) and save cleanly on `staging`.
- [ ] Verify tenant pricing tiers (`min_count`, `max_count`, `unit_price`, `currency`, `is_individual`) are configured and reflected in `GET /api/v1/tenants/billing/`.

### B. Backend API Contracts & Math (`DSB_ADMIN_API_URL`)

- [ ] `GET /api/v1/tenants/billing/`: validate schema (`currency`, `pricing_tiers[]`, `is_current`, `current_month.{period, date_from, date_to, active_contractors_count, unit_price, currency, amount, is_individual, next_tier_at}`).
- [ ] Verify active contractor definition: only contractors with >= 1 **closed & customer-confirmed** shift in the current calendar month are counted (unconfirmed/cancelled/pending shifts excluded).
- [ ] Verify flat-tier calculation (`amount = unit_price * active_contractors_count`), `is_current` highlight, and `next_tier_at` boundary (`null` on top tier; `unit_price/currency/amount = null` if no tier matches).
- [ ] Verify individual tier (`max_count: null`, `unit_price: null`, `is_individual: true`) returns expected contract.
- [ ] `GET /api/v1/tenants/billing/snapshots/`: verify `limit`/`offset` pagination, descending period order, `applied_tier`, `pricing_tiers_snapshot`, `nbu_rate`, `nbu_rate_date`, `amount_uah`, `payment_status` (`unpaid` | `paid`).
- [ ] `GET /api/v1/tenants/billing/snapshots/<uuid>/`: verify `contractors[]` contains `contractor_id` (nullable if deleted), `full_name`, and `closed_shifts_count`.
- [ ] `GET /api/v1/tenants/billing/snapshots/<id>/invoice/` & `.../report/`: verify `200 OK`, `application/pdf`, `Content-Disposition` filename (`rakhunok-YYYY-MM.pdf`, `zvit-YYYY-MM.pdf`).

### C. Security, RBAC & Multi-Tenant Isolation

- [ ] Unauthenticated request to all 5 billing endpoints returns `401 Unauthorized`.
- [ ] Non-admin roles (`DSB_FORA_AGENT_EMAIL`, `DSB_FORA_HR_PHONE`, contractor token) receive `403 Forbidden` on billing dashboard, snapshots, invoice PDF, and report PDF.
- [ ] Cross-tenant isolation: another tenant's admin requesting `DSB_FORA` snapshot UUID (`detail`, `invoice`, `report`) receives `404 Not Found`.

### D. Web UI (`https://stage-crm-business.dospravy.com.ua/billing`)

- [ ] Tenant Admin (`DSB_FORA_ADMIN_EMAIL`) sees `/billing` navigation item and page loads without console/network `5xx` errors; non-admin roles cannot access or use `/billing`.
- [ ] **Current Period Block:** displays current month label, live active contractors count, tier progress scale (`is_current` highlighted), `"за домовленістю"` for individual tier, and `"ще N до наступного"` hint when `next_tier_at != null`.
- [ ] **Payment Profile Block:** displays real tenant requisites (not Figma placeholder `ТОВ «Ритейл Груп»`); verify whether `"Редагувати"` button is hidden/disabled or non-misleading.
- [ ] **Snapshots List & Filters:** cards show month, contractor count, company/email, NBU rate chip, UAH total, status badge (`Оплачено` / `Не сплачено`, no `Прострочено`), and `"Рахунок №..."` + `"Звіт за <місяць>"` buttons.
- [ ] **Date Range Filter & Search:** month-range picker and search input filter snapshot cards accurately, including empty state (`0` results).
- [ ] **PDF Download UX:** clicking `"Рахунок"` and `"Звіт"` triggers authenticated download of valid `.pdf` files without broken links or UI errors.

### E. PDF Invoice & Report Content & Formatting

- [ ] **Invoice (`rakhunok-YYYY-MM.pdf`):** verify sequential per-tenant invoice number, creation date (last day of month), contract date/number, Supplier (`ТОВ «ДоСправи»`) & Customer requisites (including `Адреса`, `IBAN`, `Банк`, `E-mail`), service period (`01..30/31`), net UAH amount, VAT `20.00%`, and gross total (`net * 1.20` rounded to 2 decimals).
- [ ] **Report (`zvit-YYYY-MM.pdf`):** verify period, contractor count × USD price, NBU rate & date (`amount_uah = round(usd_amount * nbu_rate, 2)`), VAT `20%`, total, tenant tier table (`pricing_tiers_snapshot`), and active contractors table (`№`, `ПІБ`, `Кількість закритих змін`, sum row).
- [ ] **Formatting Audit (Check pre-discovered defects from `#23169` attachments!):**
    - [ ] Double comma after ІПН (`322948910136,,`) fixed or explained.
    - [ ] Extra parentheses around bank (`(ПАТ «ВСТ БАНК»)`) fixed or explained.
    - [ ] Duplicate address prefix (`Адреса: Місцезнаходження: ...`) fixed or explained.
    - [ ] Missing contract number (`ДОГОВІР від ...`) and typo `"створить"` vs `"створіть"` checked with PM.

### F. Edge Cases & Immutability

- [ ] Deleted contractor stays in historical snapshot (`contractor_id: null`, `full_name` preserved) with unchanged invoice total.
- [ ] Updating tenant requisites or pricing tiers in Admin does NOT retroactively mutate already-created past snapshots (`pricing_tiers_snapshot` + copied requisites preserved).
- [ ] `0` active contractors in a month (or `null` NBU rate / UAH-native tier) renders gracefully on UI/API/PDF without `500` or `NaN`.

---

## 3. Pre-Identified Findings & Weak Spots (From `#23169` Review)

1. **PDF Formatting Bugs in `30383_rakhunok-2026-10.pdf`:** double comma after ІПН (`322948910136,,`), parentheses around bank `(ПАТ «ВСТ БАНК»)`, `Адреса: Місцезнаходження:...` label duplication, missing contract number (`ДОГОВІР від 27.08.2026`), and typo `"створить новий платіжний профіль"`.
2. **Wording Discrepancy in `30384_zvit-2026-10.pdf`:** calculation policy says `"додаткова робоча зміна"`, whereas table counts `"Кількість закритих змін"`.
3. **Figma vs Implementation Drift:** `"Прострочено"` status removed; Payment Profile editing disabled/deferred; prices moved from FE hardcode to BE tiers (`1–500 -> $5`, `501–9999 -> $3` in test PDF vs `$5/$4/$3/$2` in Figma).
4. **Access Note:** Planning task `#23072` returned `403 Forbidden` for current Redmine API key (different project permissions).
5. **Post-Prod Ops Note (`#124883`):** PM requested adding prod Fora requisites after release and validating prod-generated PDFs with PO.

---

## 4. Automated Test Suite & Execution Results (`2026-11-30`)

### Added Files

- `config/env.ts` (`requireDsbBillingApiEnv`, `requireDsbBillingWebEnv`)
- `shared/api/schemas/billing.schema.ts` (strict Zod v4 schemas for `#23169`)
- `shared/api/admin/billingApi.ts` (`BillingApi`)
- `shared/helpers/pdfReader.ts` & `shared/helpers/billingAssertions.ts`
- `tests/api/billing/billing.positive.api.spec.ts` (`[DSB-BILLING-001..004]`)
- `tests/api/billing/billing.negative.api.spec.ts` (`[DSB-BILLING-005..007]`)
- `tests/web/crm/pages/BillingPage.ts` & `tests/web/crm/specs/billing/billing.{positive,negative}.web.spec.ts` (`[DSBCRM-BILLING-001..004]`)

### Live Execution Summary

- **Static Gates (`typecheck`, `lint`, `imports:check`, `registry:check`, `wiki:check`, `format:check`):** PASSED (`0` errors, `0` warnings).
- **`staging` (`https://stage-crm-business.dospravy.com.ua/billing`):**
    - API: `1 passed, 6 failed` (`[DSB-BILLING-007]` passed; `[DSB-BILLING-001..006]` failed because BE `#23169` MRs !145/!148 are merged to `development` only, not deployed to `staging` yet — `requisites`, `invoice_number`, `vat_uah`, `total_uah`, `invoice_url`, `report_url` missing, and `/invoice/` + `/report/` return `404` even though FE renders buttons!).
    - Web: `1 passed, 3 failed` (`[DSBCRM-BILLING-004]` CRM Agent denied `/billing` passed; `[DSBCRM-BILLING-001..003]` failed on BE `#23169` contract drift).
- **`dev` (`https://dev-crm-business.dospravy.com.ua/billing`):**
    - API: `4 passed, 3 failed` (`[DSB-BILLING-004]` Report PDF + `[DSB-BILLING-005..007]` 401/RBAC 403/404 passed; `[DSB-BILLING-001]` failed: `requisites` is `null`; `[DSB-BILLING-002]` failed: `invoice_number` is `null` and `invoice_url`/`report_url` use `http://` instead of `https://`; `[DSB-BILLING-003]` failed: `rakhunok-2026-10.pdf` has blank `Замовник`/`Платник` section when `requisites` is `null`).
    - Web: `3 passed, 1 failed` (`[DSBCRM-BILLING-002]` filter, `[DSBCRM-BILLING-003]` real PDF downloads `rakhunok-2026-10.pdf` & `zvit-2026-10.pdf`, and `[DSBCRM-BILLING-004]` Agent RBAC passed; `[DSBCRM-BILLING-001]` failed because FE hardcodes `ТОВ «ФОРА»` / `UA303071230000026007010063208` while API `requisites` is `null`, shows net `34 602,27 грн` instead of `total_uah` `41 522,72 грн`, and omits `Не сплачено` status badge).

### Remaining Manual / Follow-Up Items

- [ ] Deploy `#23169` BE changes to `staging` and populate Fora `Billing requisites` in Django Admin (`dev` & `staging`).
