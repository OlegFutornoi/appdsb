# DS Order Shift Calendar Mobile iOS Tests

> Redmine [#23609](https://redmine.eco-n-tech.co.uk/issues/23609)

## Run Commands

| Scenario / Suite                               | Command                                                                                                                                      |
| :--------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- |
| Full Order Shift Calendar Mobile Suite (`dev`) | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec tests/mobile/ds/specs/order-shift-calendar/`                                      |
| Positive Suite (`[DS-SHIFTCAL-001]`..`006`)    | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec tests/mobile/ds/specs/order-shift-calendar/order-shift-calendar.positive.spec.ts` |
| Negative Suite (`[DS-SHIFTCAL-007]`..`010`)    | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec tests/mobile/ds/specs/order-shift-calendar/order-shift-calendar.negative.spec.ts` |

## Coverage Summary

- **Positive (`order-shift-calendar.positive.spec.ts`):**
    - `[DS-SHIFTCAL-001]` Horizontal calendar replaces start/end dates, scrolls 7+ days, excludes gaps, and allows overnight shift.
    - `[DS-SHIFTCAL-002]` Multi-slot same-day selection, reopen preservation, deselection, and cross-day batch apply.
    - `[DS-SHIFTCAL-003]` Cross-day mixed full+free queue sheet `"Обрати інший час"` recovery to free-only apply.
    - `[DS-SHIFTCAL-004]` 60h security check `<60h` shield/warning block, `>=60h` apply, and post-CRM-confirm unlock.
    - `[DS-SHIFTCAL-005]` 3 status badges (confirmed, pending, queued) and same-day mixed-status priority.
    - `[DS-SHIFTCAL-006]` Order opened from `"Завдання"` shows `"Ваша зміна: <Дн>, <HH:MM–HH:MM>"` vs absent from Feed.
- **Negative (`order-shift-calendar.negative.spec.ts`):**
    - `[DS-SHIFTCAL-007]` Zero-selection and dismissed time-sheet tap apply sends zero backend applications.
    - `[DS-SHIFTCAL-008]` Guest browses horizontal calendar & time sheet without crash and apply opens login modal.
    - `[DS-SHIFTCAL-009]` Already-confirmed/pending/queued shifts cannot be duplicate-submitted.
    - `[DS-SHIFTCAL-010]` Stale-full race when Actor A fills a free shift between opening Order Details and tapping apply.
