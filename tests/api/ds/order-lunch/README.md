# DS Order Paid Lunch API (`#23601`)

> **Source of Truth:** Redmine [#23601](https://redmine.eco-n-tech.co.uk/issues/23601) (`[BE] Параметр оплачуваного обіду`, merged in `development`)

## Run Commands

| Scenario / Suite                      | Command                                                                                                                           |
| :------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------- |
| Full Paid Lunch API Suite (`dev`)     | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts tests/api/ds/order-lunch/`                                 |
| Positive Flows Only (`dev`)           | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts tests/api/ds/order-lunch/order-lunch.positive.api.spec.ts` |
| Negative, BVA & Security Only (`dev`) | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts tests/api/ds/order-lunch/order-lunch.negative.api.spec.ts` |
| Smoke Paid Lunch Tests (`dev`)        | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts tests/api/ds/order-lunch/ --grep "@smoke"`                 |
| Prod-Safe Unauthenticated Auth Check  | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts tests/api/ds/order-lunch/ --grep "@prod_safe"`             |

## Coverage Summary

### `order-lunch.positive.api.spec.ts`

- **`[API-LUNCH-001]`** (`@smoke`, `@mutating`): Default unpaid values (`is_lunch_paid=false, lunch_duration=null, lunch_rate=null`), unpaid `lunch_duration=30`, and stripping `lunch_rate` when `is_lunch_paid=false`.
- **`[API-LUNCH-002]`** (`@smoke`, `@mutating`): Paid lunch (`is_lunch_paid=true, lunch_duration=60, lunch_rate="150.50"`) persistence across `POST`, HR detail, CRM detail, and filtered CRM list.
- **`[API-LUNCH-003]`** (`@regression`, `@mutating`): Optional `lunch_duration=null`, valid boundaries (`0`, `32767`), and `POST /v1/orders/order/{id}/clone/` lunch-field check.
- **`[API-LUNCH-004]`** (`@smoke`, `@mutating`): `PATCH /v1/orders/external/{id}/` unpaid stripping, `false -> true`, idempotent `true`, partial `lunch_duration`/`lunch_rate` updates, and `true -> false` on `active` order.
- **`[API-LUNCH-005]`** (`@smoke`, `@mutating`): Auto-activation control (unpaid active baseline) vs single-field diffs (`is_lunch_paid`, `lunch_duration` `30->60`, `30->null`).
- **`[API-LUNCH-006]`** (`@regression`, `@mutating`): Auto-activation control (paid active baseline) vs single-field diffs (`lunch_rate`, mirror `true->false`).
- **`[API-LUNCH-007]`** (`@regression`, `@mutating`): Zero impact of paid lunch parameters on `shifts[0].shift_cost` and `hourly_rate`.

### `order-lunch.negative.api.spec.ts`

- **`[API-LUNCH-008]`** (`@regression`, `@mutating`): `POST` paid lunch with omitted / `null` / `""` `lunch_rate` rejected (`400`).
- **`[API-LUNCH-009]`** (`@regression`, `@mutating`): `PATCH` paid lunch without `lunch_rate`, clearing `lunch_rate` while paid, and `true -> false -> true` without rate rejected (`400`).
- **`[API-LUNCH-010]`** (`@regression`, `@mutating`): BVA on `lunch_duration`, `lunch_rate` (strict + business bounds), and `is_lunch_paid`.
- **`[API-LUNCH-011]`** (`@regression`, `@prod_safe`): OWASP API2 anonymous & malformed JWT `401` on `POST` and nil-UUID `PATCH`.
- **`[API-LUNCH-012]`** (`@regression`, `@mutating`): OWASP API5 Contractor BFLA (`401`/`403`) on `POST`/`PATCH` and API1 nil-UUID `404`.
- **`[API-LUNCH-013]`** (`@regression`, `@mutating`): OWASP API3 mass-assignment (`status="active"`, `is_staff`) guard.
- **`[API-LUNCH-014]`** (`@regression`, `@mutating`): OWASP API8 SQLi & XSS fuzzing (`4xx`, zero server leaks).
