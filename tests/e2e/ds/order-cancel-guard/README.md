# Order Cancel Push Notifications & Live Shift UI (DS E2E — Real iPhone)

> **Source of Truth:** Redmine [#23615](https://redmine.eco-n-tech.co.uk/issues/23615)

## Run Commands

| Scope / Case                             | Command                                                                                                                             |
| :--------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------- |
| Positive E2E suite (`001`, `003`, `004`) | `TEST_ENV=dev npx wdio run ./config/wdio.e2e.conf.ts --spec tests/e2e/ds/order-cancel-guard/order-cancel-push.positive.e2e.spec.ts` |
| Negative E2E suite (`002`)               | `TEST_ENV=dev npx wdio run ./config/wdio.e2e.conf.ts --spec tests/e2e/ds/order-cancel-guard/order-cancel-push.negative.e2e.spec.ts` |

## Coverage Summary

- **`order-cancel-push.positive.e2e.spec.ts`**:
    - **`[E2E-ORDERCANCEL-001]`**: Verifies on real iPhone that cancelling an order with 1 `agreed` + 2 `assigned` shifts delivers **exactly 1 deduplicated** FCM push notification in iOS Notification Center (`А1`, `А2`).
    - **`[E2E-ORDERCANCEL-003]`**: Verifies on real iPhone that `DELETE` of an `assigned` shift (`204`) delivers a push (`В7`) while cancelling a `miss_work` order sends `0` pushes.
    - **`[E2E-ORDERCANCEL-004]`**: Verifies on real iPhone that a live `working` shift remains visible and controllable (`Стоп`/`Пауза`) in the DS iOS app after the order is cancelled (`Б7`).
- **`order-cancel-push.negative.e2e.spec.ts`**:
    - **`[E2E-ORDERCANCEL-002]`**: Verifies **0** pushes arrive on iPhone when cancelling `agreed`-only / `applied`-only orders or when `DELETE` is blocked (`409`) on a mixed (`agreed` + `assigned`) shift (`А3`, `А4`, `В6`).
