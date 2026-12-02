# DS Mobile Analytics E2E Tests (`#23500` & `#23541`)

## Run Commands

> Requires unlocked real iPhone (`ДоСправи DEV`) with Wi-Fi HTTP proxy pointing to Mac Proxyman (`proxyman-cli proxy-host`, SSL Proxying enabled for target API domain).
> **Fresh-install specs (`002`, `005`, `006`, `007`)** require deleting and reinstalling `ДоСправи DEV` (`com.towork`) from TestFlight without opening manually before each spec run.

| Scenario                                                 | Command                                                                                                                |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Live iPhone + Proxyman Analytics E2E (dev)               | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/ds/analytics/ds-analytics-events.positive.e2e.spec.ts`            |
| Fresh Onboarding + Tour + Analytics E2E (dev)            | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/ds/analytics/ds-onboarding-analytics.positive.e2e.spec.ts`        |
| First JDP Tour 1/3..3/3 + Analytics E2E (dev)            | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/ds/analytics/ds-jdp-tour-analytics.positive.e2e.spec.ts`          |
| Session Lifecycle (`install_session`) E2E (dev)          | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/ds/analytics/ds-session-lifecycle-analytics.positive.e2e.spec.ts` |
| Deeplink-to-Order Deferred `first_feed_viewed` (staging) | `npm run run:tests -- e2e --env=staging --spec=tests/e2e/ds/analytics/ds-deeplink-feed-viewed.positive.e2e.spec.ts`    |
| Organic Fresh Install `first_feed_viewed` (staging)      | `npm run run:tests -- e2e --env=staging --spec=tests/e2e/ds/analytics/ds-organic-feed-viewed.positive.e2e.spec.ts`     |
| Deeplink-to-Order Without Feed Visit (staging)           | `npm run run:tests -- e2e --env=staging --spec=tests/e2e/ds/analytics/ds-deeplink-feed-viewed.negative.e2e.spec.ts`    |
| All `#23541` `first_feed_viewed` specs (pattern)         | `npm run run:tests -- e2e --env=staging --spec="tests/e2e/ds/analytics/ds-*-feed-viewed.*.e2e.spec.ts"`                |

## Coverage

- **`ds-analytics-events.positive.e2e.spec.ts`**:
    - `[E2E-ANALYTICS-001]` Cold-launches `com.towork`, ensures Dev Tools Proxy (`proxyman-cli proxy-host`), switches SERP ↔ Map, opens JDP & taps Apply (no shift selected), navigates all 4 bottom tabs, captures `POST /api/v1/analytics/sessions/events/` via Proxyman HAR, and strictly asserts headers, `accepted`/`rejected`, cross-entity links (`search_id` -> `jdp_id`), unique `event_id`/`action_id` UUIDs, and Google Doc `session_search` §4 (`type: "map"`).
- **`ds-onboarding-analytics.positive.e2e.spec.ts`**:
    - `[E2E-ANALYTICS-002]` Verifies freshly installed `com.towork` onboarding slides (`Тут обираєте ви, а не вас!`, `Робота поруч із вами`, `Час під вашим контролем`), handles iOS system permission alerts (Push, Location, optional ATT), verifies SERP coach-mark tour `1/5`–`5/5` (including `Назад` navigation) & Address tooltip dismissal, auto-enables Dev Tools Proxy, and verifies `session_onboarding` batches in Proxyman HAR.
- **`ds-jdp-tour-analytics.positive.e2e.spec.ts`**:
    - `[E2E-ANALYTICS-003]` Verifies first-open JDP coach-mark tour `1/3`–`3/3` (`Як дістатись`, `Вибір зміни` with `Назад`, `Підтвердження зміни`) with Dev Tools Proxy active and asserts JDP tour `session_onboarding` (`Show`/`Finish`) + `session_jdp` events in Proxyman HAR.
- **`ds-session-lifecycle-analytics.positive.e2e.spec.ts`**:
    - `[E2E-ANALYTICS-004]` Runs on already-onboarded `com.towork` with Dev Tools Proxy active: records `X-Session-ID`, backgrounds app for `5s`, kills and reopens within 30m, and strictly asserts GA4 30-min session continuity (`X-Session-ID` unchanged) and `table: "install_session"` (`end_date`, `start_date`, mobile `flags` `8`/`16`) per `#23465` (`#124702` & `#124713`).
- **`ds-deeplink-feed-viewed.positive.e2e.spec.ts`** (`@e2e @ds @smoke @regression @positive @mutating @launch` — `#23541`):
    - `[E2E-ANALYTICS-005]` Fresh install launched via live active order OneLink deeplink (`OrdersApi`) -> onboarding -> Order JDP -> asserts `onboarding_complete` persisted and `first_feed_viewed` strictly absent (`0` in `analytics_productevent` DB + Proxyman/best-effort AppsFlyer HAR) -> navigates back to Feed -> asserts `first_feed_viewed` fires once and does not duplicate on SERP <-> Map switch.
- **`ds-organic-feed-viewed.positive.e2e.spec.ts`** (`@e2e @ds @regression @positive @mutating @launch` — `#23541`):
    - `[E2E-ANALYTICS-006]` Organic fresh install (no deeplink) -> onboarding -> Feed (SERP) -> asserts both `onboarding_complete` and `first_feed_viewed` persist once in `analytics_productevent` without duplication on SERP <-> Map switch.
- **`ds-deeplink-feed-viewed.negative.e2e.spec.ts`** (`@e2e @ds @regression @negative @mutating @launch` — `#23541`):
    - `[E2E-ANALYTICS-007]` Fresh install launched via live active order OneLink deeplink -> onboarding -> Order JDP -> backgrounds and terminates app without ever visiting Feed/Map -> asserts `onboarding_complete` persisted and `first_feed_viewed` strictly `0` in `analytics_productevent` DB and Proxyman/best-effort AppsFlyer HAR.
