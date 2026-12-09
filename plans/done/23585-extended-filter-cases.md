# Extended CRM Order Search & Filter UI Cases (`#23585`)

> **Source of Truth:** Redmine [#23585](https://redmine.eco-n-tech.co.uk/issues/23585) (related: [#23536](https://redmine.eco-n-tech.co.uk/issues/23536))
> **Branch:** `issues-23585`
> **Evidence:** `evidence: N/A` (interactive execution verified live on dev 6/6 Web & prod 4/4 Web + npm run verify + test:infra 14/14)
> **Standard:** `config/qa-test-standards.json`
> **Target Layers:** CRM Web UI (`tests/web/ds/crm/pages/ActiveOrdersPage.ts` + `tests/web/ds/crm/specs/order-search/`)

## Scope Summary

Covers all remaining interactive CRM filter & search cases verified during `#23585` Prod/Dev audit:

1. Search by **address** (street/city) alongside title and company under `Активні`.
2. **Unapplied draft filter guard**: toggling filter checkboxes and dismissing popover without clicking «Застосувати» must not leak into search.
3. **Date-end filters (`Завтра` + `Свій період` custom calendar range picker)**: exact `date_end_from` / `date_end_to` query params and chip synchronization.
4. **Tab switch persistence (`Ордери` ↔ `Відгуки`)**: preserves active filter chips and search input value.
5. **«Показати більше» (`offset=20`) pagination**: preserves active `status` filter and zero status leaks across pages.
6. **Deterministic `Архівні` isolation + date-window cutoff on `status=active` orders** (`@mutating`): proves `Архівні` shows only archived orders and date filter cuts off `status=active` orders whose `date_end` is outside the selected window.

## Ordered Execution Checklist

- [x] Create branch `issues-23585` and inspect `ActiveOrdersPage.ts` / `order-search.positive.web.spec.ts`.
- [x] Extend `ActiveOrdersPage.ts` with `toggleFilterDraftAndDismissWithoutApplying()`, `applyCustomDateRangeAndCapture()`, `switchToApplyRequestsAndBackToOrders()`, `getSearchInputValue()`, and `clickLoadMoreIfVisibleAndVerify()`.
- [x] Extend `tests/web/ds/crm/specs/order-search/order-search.positive.web.spec.ts` & `README.md` with address search in `[CRM-ORDERSEARCH-001]`, `[CRM-ORDERSEARCH-005]` (`@prod @prod_safe`), and `[CRM-ORDERSEARCH-006]` (`@mutating`).
- [x] Run `npm run format && npm run registry:sync && npm run wiki:sync && npm run repo:map && npm run verify && npm run test:infra` and execute live tests on `dev` (6/6 PASS) and `@prod_safe` on `prod` (4/4 PASS).
- [x] Commit cleanly via Husky (`git-commit`) with all static, AST, registry, wiki, and plan-closure gates green.
