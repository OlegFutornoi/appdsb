# DSB CRM Web Promotions Tests (`#23523` + `#23574` + `#23656` / `#23679`)

## Run Commands

| Scope / Scenario                          | Command                                                                                                                                       |
| :---------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| Full DSB CRM Web Promotions suite (`dev`) | `npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/dsb/crm/specs/promotions`                                 |
| Positive suite only                       | `npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/dsb/crm/specs/promotions/promotions.positive.web.spec.ts` |
| Negative / Security suite only            | `npx playwright test --config=./config/playwright.config.ts --project=crm tests/web/dsb/crm/specs/promotions/promotions.negative.web.spec.ts` |
| Prod-safe Web smoke checks                | `npm run run:tests -- crm --env=dev --spec="tests/web/dsb/crm/specs/promotions/*.spec.ts" --tag=@prod_safe`                                   |

## Coverage Summary

- **`promotions.positive.web.spec.ts` (`[DSBCRM-PROMO-001]`–`[DSBCRM-PROMO-005]`):**
    - `/locations` «Гарячі» column, immediate per-row flame toggle (`PUT /v1/orders/store-promotions/` + persisted `is_hot` with zero cache lag).
    - 3-state `Гарячі` server sorting (`ordering=-is_hot,-created_at`, `is_hot,-created_at`, `-created_at`) with DOM-to-API parity.
    - «Реклама локації» modal: `N/50` counter, debounced location search, `client_type` chips (`Магазин · ...`), chip removal, `replace: true` persistence.
    - Spec-truth `test.fail` checks for unimplemented FE scope: `#23523` CRM Order `Гаряча пропозиція` badge & `+10%` rate (`[DSBCRM-PROMO-004]`), and `#23656`/`#23679` Admin sidebar «Реклама / Просування» section (`[DSBCRM-PROMO-005]`).
- **`promotions.negative.web.spec.ts` (`[DSBCRM-PROMO-006]`–`[DSBCRM-PROMO-009]`):**
    - Unauthenticated `/locations` redirect to `/login` with zero API data leak.
    - Missing `shop_number` flame toggle Ukrainian error (`у локації не заповнено номер магазину`).
    - `#23574` 50-shop cap Ukrainian error toast (`Рекламувати можна не більше 50 локацій на місяць`) without raw English error leakage.
    - XSS & non-matching search safety in `/locations` table and modal with zero runtime/console errors.
