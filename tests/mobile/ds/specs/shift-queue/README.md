# DS Mobile iOS Shift Queue Tests (`#23610`)

## Run Commands

| Scope / Scenario                        | Command                                                                                                                                                                                          |
| :-------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full Mobile Shift Queue suite (`dev`)   | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec tests/mobile/ds/specs/shift-queue/shift-queue.positive.spec.ts --spec tests/mobile/ds/specs/shift-queue/shift-queue.negative.spec.ts` |
| Positive Shift Queue flows (`@smoke`)   | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec tests/mobile/ds/specs/shift-queue/shift-queue.positive.spec.ts`                                                                       |
| Negative / Cancel flows (`@regression`) | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec tests/mobile/ds/specs/shift-queue/shift-queue.negative.spec.ts`                                                                       |
| Single case (`[DS-QUEUE-001]`)          | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec tests/mobile/ds/specs/shift-queue/shift-queue.positive.spec.ts --mochaOpts.grep "DS-QUEUE-001"`                                       |

## Coverage Summary

- **`shift-queue.positive.spec.ts`**
    - `[DS-QUEUE-001]` Single full shift (`is_full=true`) opens the queue sheet displaying `"Ви будете у черзі на цю зміну №1"` (`applications_count + 1`), shift chip, info text, and `"Чекати в черзі"` persists the queued application in backend without over-assignment.
    - `[DS-QUEUE-002]` Mixed full + free shift selection opens `"Ви у черзі на наступні зміни:"` with `"Решта змін чекають на підтвердження"` and `"Чекати в черзі"` submits both shifts.
    - `[DS-QUEUE-003]` Selecting only a free shift (`is_full=false`) bypasses the queue sheet and submits directly.
- **`shift-queue.negative.spec.ts`**
    - `[DS-QUEUE-004]` Tapping `"Обрати інший час"` on a single full shift dismisses the queue sheet and sends zero applications to backend.
    - `[DS-QUEUE-005]` Tapping `"Обрати інший час"` on a mixed full + free selection dismisses the queue sheet and sends ZERO applications (neither full nor free, per `#23610#note-3`/`#note-4`).
