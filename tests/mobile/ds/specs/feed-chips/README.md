# DS Feed Quick Filter Chips (iOS)

> Source of Truth: Redmine [#23554](https://redmine.eco-n-tech.co.uk/issues/23554) (related BE/FE [#23553](https://redmine.eco-n-tech.co.uk/issues/23553))

## Run Commands

| Scope                                  | Command                                                                                                                                                      |
| :------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Positive suite (`dev`, real iPhone)    | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec ./tests/mobile/ds/specs/feed-chips/feed-chips.positive.spec.ts`                                   |
| Negative suite (`dev`, real iPhone)    | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec ./tests/mobile/ds/specs/feed-chips/feed-chips.negative.spec.ts`                                   |
| Read-only smoke (`[DS-FEEDCHIPS-001]`) | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec ./tests/mobile/ds/specs/feed-chips/feed-chips.positive.spec.ts --mochaOpts.grep DS-FEEDCHIPS-001` |
| All DS feed-chips specs (`dev`)        | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec ./tests/mobile/ds/specs/feed-chips/*.spec.ts`                                                     |

## Coverage Summary

- **`feed-chips.positive.spec.ts`**
    - `[DS-FEEDCHIPS-001]` (`@prod_safe @smoke`): Verifies all 8 chips from `GET /v2/orders/order/feed-filters/` render on Feed List in exact BE order with exact `enabled` state, hide on scroll down & reappear on scroll up, and are hidden on Map view.
    - `[DS-FEEDCHIPS-002]` (`@mutating @regression`): Seeds two active orders via API (`Нічні зміни` + `З проживанням` vs `Своє авто`), verifies single-chip recall + precision, multi-select AND intersection, compatibility with feed sorting, background/resume persistence, non-matching chip exclusion, and `CleanupRegistry` teardown.
- **`feed-chips.negative.spec.ts`**
    - `[DS-FEEDCHIPS-003]` (`@prod_safe @negative`): Verifies `"Віддалена робота"` (`is_available: false`) is disabled (`enabled=false`), ignores taps without altering feed state, and out-of-scope subscription UI is absent.
    - `[DS-FEEDCHIPS-004]` (`@prod_safe @negative @boundary`): Verifies a zero-match multi-chip combination renders `"Результатів не знайдено"` cleanly and recovers when chips are deselected.
