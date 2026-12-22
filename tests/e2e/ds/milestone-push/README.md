# Push Notifications E2E Suite (DS iOS)

## Run Commands

| Scenario / Suite                                             | Command                                                                                                                          |
| :----------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------- |
| **New Offer Push Smoke (`[E2E-PUSH-002]`, ~1m)**             | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/ds/milestone-push/new-offer-push.positive.e2e.spec.ts`                      |
| **Order Invite Sound Push (`[E2E-PUSH-004]`, ~2m)**          | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/ds/milestone-push/order-invite-push.positive.e2e.spec.ts`                   |
| **Shift End Reminder `-5m` (`[E2E-PUSH-003]`, ~2–5m)**       | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/ds/milestone-push/shift-reminder-end-push.positive.e2e.spec.ts`             |
| **5th Finished Shift Push (`[E2E-PUSH-001]`, keep data)**    | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/ds/milestone-push/fifth-finished-shift-push.positive.e2e.spec.ts`           |
| **5th Finished Shift Push (`[E2E-PUSH-001]`, with cleanup)** | `npm run run:tests -- e2e --env=dev --cleanup --spec=tests/e2e/ds/milestone-push/fifth-finished-shift-push.positive.e2e.spec.ts` |
| **All Push E2E Tests**                                       | `npm run run:tests -- e2e --env=dev --spec="tests/e2e/ds/milestone-push/*.e2e.spec.ts"`                                          |

## Coverage Summary

- **`new-offer-push.positive.e2e.spec.ts`**
    - **`[E2E-PUSH-002]`** (`@e2e @ds @smoke @regression @positive @mutating @orders`): Fast canary test verifying end-to-end iOS push delivery (device token registration + SpringBoard Notification Center card + iOS `apsd` syslog) right after CRM approves a matching vacancy (`change-status -> active`).
- **`order-invite-push.positive.e2e.spec.ts`**
    - **`[E2E-PUSH-004]`** (`@e2e @ds @regression @positive @mutating @orders`): Verifies `order_invite` push delivery and `com.towork` `order_invite.caf` (`aps.sound`) syslog verification on a real iPhone (`#23678`; control `new_job` push is covered by `[E2E-PUSH-002]` and `[API-INVPUSH-002]`).
- **`shift-reminder-end-push.positive.e2e.spec.ts`**
    - **`[E2E-PUSH-003]`** (`@e2e @ds @regression @positive @mutating @orders`): Beat-aligned short-shift test (`date_end = nextBeatTick + 5m`) verifying that a contractor in `working` state receives the **`REMINDER_END`** push (**«Завершення зміни 🙌🏻»** / _«Натисніть «Завершити зміну», щоб усе зарахувалося.»_) 5 minutes before `date_end`, then finishes the shift in DS iOS UI and confirms via HR API.
- **`fifth-finished-shift-push.positive.e2e.spec.ts`**
    - **`[E2E-PUSH-001]`** (`@e2e @ds @regression @positive @mutating @orders`): Registers fresh Contractor 2 via API, completes Shifts #1–#4 via API with HR ratings (`5, 4, 5, 5`) submitted before confirmation (`agreed`), logs into DS iOS on a real iPhone (verifying `GET /v1/notifications/uids/` push token registration + moderation canary push), executes Shift #5 in DS iOS UI (`Start → Hold → Stop → Report`), submits HR rating `5` + confirms `agreed` (`completed_shifts_count == 5`), opens **"Завдання"** → confirmed Shift #5 (**"Зміну підтверджено"**), and runs a 5-layer push check for **`FIFTH_FINISHED_SHIFT`** (`🏆 Ви — надійний виконавець!`).
