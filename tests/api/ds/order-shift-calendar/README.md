# DS Order Shift Calendar API Tests

> Redmine [#23609](https://redmine.eco-n-tech.co.uk/issues/23609)

## Run Commands

| Scenario / Suite                                        | Command                                                                                                                                             |
| :------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full Order Shift Calendar API Suite (`dev`)             | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts tests/api/ds/order-shift-calendar/`                                          |
| Positive Suite (`[API-SHIFTCAL-001]`..`004`)            | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts tests/api/ds/order-shift-calendar/order-shift-calendar.positive.api.spec.ts` |
| Negative & Security Suite (`[API-SHIFTCAL-005]`..`008`) | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts tests/api/ds/order-shift-calendar/order-shift-calendar.negative.api.spec.ts` |
| Prod-Safe Auth/BFLA/BVA Probe (`[API-SHIFTCAL-007]`)    | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts --grep "API-SHIFTCAL-007"`                                                   |

## Coverage Summary

- **Positive (`order-shift-calendar.positive.api.spec.ts`):**
    - `[API-SHIFTCAL-001]` Multi-day batch apply persistence and `date_start`/`date_end` gap & post-overnight `Day+12` empty filtering.
    - `[API-SHIFTCAL-002]` 60h security check `can_apply` gating, `is_security_check_required=false` negative control, and CRM confirm unlock lifecycle.
    - `[API-SHIFTCAL-003]` 3-status (`assigned`, `applied` free, `applied` full) + same-day mixed-status `shifts/my/` parity and Actor A/B BOLA isolation.
    - `[API-SHIFTCAL-004]` Day vs evening vs overnight `is_night` classification boundaries.
- **Negative & Security (`order-shift-calendar.negative.api.spec.ts`):**
    - `[API-SHIFTCAL-005]` Mixed `<60h + >=60h` batch apply atomic `400` rejection with zero partial creation.
    - `[API-SHIFTCAL-006]` Duplicate re-apply to already-confirmed/pending/queued shifts rejected with `400`.
    - `[API-SHIFTCAL-007]` Pure `@prod_safe` OWASP API2 (`401` anon/invalid JWT), API5 (`403` HR/CRM BFLA), and nil/malformed UUID BVA.
    - `[API-SHIFTCAL-008]` Inactive-order BOLA apply rejection, BVA payloads, and OWASP API8 SQLi/XSS fuzzing.
