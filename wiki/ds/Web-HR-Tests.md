# Web Tests — DS HR Cabinet

> Auto-generated from `tests/web/ds/hr/specs/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Playwright Web UI тести DS HR / Бізнес-порталу.

## Зміст

- [`order-security`](#order-security)

---

<a id="order-security"></a>

## DS HR Order Creation Security Check Web UI Tests (`#23557`, `#23556`)

> **Source of Truth:** Redmine [#23557](https://redmine.eco-n-tech.co.uk/issues/23557) & [#23556](https://redmine.eco-n-tech.co.uk/issues/23556) (`BUSINESS_WEB_URL` Create Order Step 2 security fields).

### Run Commands

| Scenario / Suite                                           | Command                                                                                                          |
| :--------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------- |
| All HR Order Security Web tests on Dev (incl. `@mutating`) | `npm run run:tests -- --env=dev --spec=tests/web/ds/hr/specs/order-security`                                     |
| All HR Order Security Web tests on Staging                 | `npm run run:tests -- --env=staging --spec=tests/web/ds/hr/specs/order-security`                                 |
| Read-only negative/security guard on Dev (`@prod_safe`)    | `npm run run:tests -- --env=dev --spec=tests/web/ds/hr/specs/order-security/order-security.negative.web.spec.ts` |

### Coverage Summary

- **`order-security.positive.web.spec.ts`**:
    - `[HR-SECCHECK-001]` (`@mutating @smoke`, non-`@prod`) Seeds known security values on the HR company via API, logs in to HR Web via Phone/OTP, opens Create Order Step 2, verifies `GET /v1/companies/company/external/{hrUserId}/` prefills `#is_security_check_required`, `#security_name`, and `#security_contact`, verifies per-order override inputs, and restores the original company snapshot in `finally`.
- **`order-security.negative.web.spec.ts`**:
    - `[HR-SECCHECK-002]` (`@prod_safe @security`, non-`@prod` until Release V23 deploys) Verifies unauthenticated `/workspace` redirects to `/login` without leaking external company bootstrap data, and authenticated HR Step 2 security fields match the live bootstrap API with zero runtime errors.

---
