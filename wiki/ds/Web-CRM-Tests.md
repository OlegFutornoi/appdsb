# Web Tests — DS CRM Cabinet

> Auto-generated from `tests/web/ds/crm/specs/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Playwright Web UI тести DS CRM-кабінету менеджера / агента.

## Зміст

- [`order-deeplink`](#order-deeplink)

---

<a id="order-deeplink"></a>

## DS CRM Order Deeplink Web UI Tests (`#23513`)

> **Source of Truth:** Redmine [#23513](https://redmine.eco-n-tech.co.uk/issues/23513) (`CRM_WEB_URL/activeOrders` → Active Orders header deeplink & copy button).

### Run Commands

| Scenario / Suite                            | Command                                                        |
| :------------------------------------------ | :------------------------------------------------------------- |
| All CRM Order Deeplink Web tests (`dev`)    | `npm run run:tests -- --env=dev --grep="CRM-DEEPLINK"`         |
| Positive UI & clipboard tests only (`dev`)  | `npm run run:tests -- --env=dev --grep="CRM-DEEPLINK-00[1-5]"` |
| Negative, BVA & security tests only (`dev`) | `npm run run:tests -- --env=dev --grep="CRM-DEEPLINK-00[6-8]"` |

### Coverage Summary

- **`order-deeplink.positive.web.spec.ts`**
    - `[CRM-DEEPLINK-001]` Verifies active order with `deeplink` renders `.order-deeplink__field`, read-only `input[aria-label="Deeplink"]` matching live API, and `Копіювати` button with zero runtime errors.
    - `[CRM-DEEPLINK-002]` Verifies clicking `Копіювати` copies the exact full untruncated URL to clipboard and shows `Скопійовано!` toast.
    - `[CRM-DEEPLINK-003]` (`@mutating`) Seeds a fresh active order (before Netpeak export, `deeplink: ""`), verifies the deeplink block is hidden and only `Order <form_number>` renders, and cleans up via `CleanupRegistry`.
    - `[CRM-DEEPLINK-004]` (`@mutating`) Verifies switching across orders (`with` → freshly seeded `without` → `other with`) updates the header cleanly with zero stale URL carry-over, and cleans up.
    - `[CRM-DEEPLINK-005]` Verifies layout stability (bounding-box non-overlap, CSS truncation, zero runtime errors) across `1440px`, `1280px`, `1024px` viewports and read-only input protection.
- **`order-deeplink.negative.web.spec.ts`**
    - `[CRM-DEEPLINK-006]` BVA payloads (`""`, `"   "`, `null`, missing key, 1-char, 2048-char URL) render safely without runtime errors or overflow.
    - `[CRM-DEEPLINK-007]` XSS payload inside `deeplink` does not execute script; `navigator.clipboard.writeText` rejection causes zero uncaught page errors.
    - `[CRM-DEEPLINK-008]` Unauthenticated navigation to `/activeOrders` redirects to `/login` without exposing order data.

---
