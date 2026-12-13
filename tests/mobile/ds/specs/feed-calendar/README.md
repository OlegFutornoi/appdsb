# DS Feed Header Calendar (iOS)

> Source of Truth: Redmine [#23555](https://redmine.eco-n-tech.co.uk/issues/23555) (paired BE [#23573](https://redmine.eco-n-tech.co.uk/issues/23573))

## Run Commands

| Scope                                | Command                                                                                                                                                          |
| :----------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Positive suite (`dev`, real iPhone)  | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec ./tests/mobile/ds/specs/feed-calendar/feed-calendar.positive.spec.ts`                                 |
| Negative suite (`dev`, real iPhone)  | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec ./tests/mobile/ds/specs/feed-calendar/feed-calendar.negative.spec.ts`                                 |
| Read-only smoke (`[DS-FEEDCAL-001]`) | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec ./tests/mobile/ds/specs/feed-calendar/feed-calendar.positive.spec.ts --mochaOpts.grep DS-FEEDCAL-001` |
| All DS feed-calendar specs (`dev`)   | `TEST_ENV=dev npx wdio run ./config/wdio.ds.conf.ts --spec ./tests/mobile/ds/specs/feed-calendar/*.spec.ts`                                                      |

## Coverage Summary

- **`feed-calendar.positive.spec.ts`**
    - `[DS-FEEDCAL-001]` (`@prod_safe @smoke`): Verifies horizontal calendar renders from today (`Europe/Kyiv`) with no date selected by default, scrolls horizontally to future dates, collapses greeting on scroll down while keeping search/calendar sticky, restores on scroll up, and hides on Map view.
    - `[DS-FEEDCAL-002]` (`@mutating @smoke @regression`): Seeds a multi-shift order (Day+2 & Day+5), filters by Day+5 in the calendar, verifies the seeded order renders, and verifies re-tapping Day+5 deselects and restores the full feed.
    - `[DS-FEEDCAL-003]` (`@mutating @regression`): Seeds a Day+3 order with `Нічні зміни` advantage and verifies combined calendar date + quick filter chip intersection.
    - `[DS-FEEDCAL-006]` (`@mutating @regression`): Seeds a Day+3 combinatorial matrix via API (`no_experience`, `no_experience + weekend`, `no_experience + weekend + night_shift`, plus `Day+4` exclusion) and verifies calendar + all top filter chip combinations directly in UI without any UI login/logout/registration.
    - `[DS-FEEDCAL-007]` (`@mutating @regression @auth`): Deletes stale user & creates fresh contractor via API (zero UI registration), seeds Day+1/Day+2 orders, performs fast Phone+OTP login, verifies authenticated calendar + Day+1 filtering, and cleans up via `CleanupRegistry`.
- **`feed-calendar.negative.spec.ts`**
    - `[DS-FEEDCAL-004]` (`@prod_safe @negative @boundary`): Picks a future calendar date with 0 BE matches, verifies empty state (`"Результатів не знайдено"`) without subscription banner, and verifies feed recovery on deselect.
    - `[DS-FEEDCAL-005]` (`@prod_safe @negative @boundary`): Selects a future date, relaunches the app (`relaunchApp`), and verifies no stale date remains selected.
