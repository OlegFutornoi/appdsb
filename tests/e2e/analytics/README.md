# DS Mobile Analytics E2E Tests (`#23500`)

## Run Commands

> Requires unlocked real iPhone (`ДоСправи DEV`) with Wi-Fi HTTP proxy pointing to Mac Proxyman (`proxyman-cli proxy-host`, SSL Proxying enabled for target API domain).

| Scenario                                   | Command                                                                                                  |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Live iPhone + Proxyman Analytics E2E (dev) | `npm run run:tests -- e2e --env=dev --spec=tests/e2e/analytics/ds-analytics-events.positive.e2e.spec.ts` |

## Coverage

- **`ds-analytics-events.positive.e2e.spec.ts`**:
    - `[E2E-ANALYTICS-001]` Cold-launches `com.towork`, switches SERP ↔ Map, opens JDP & taps Apply (no shift selected), navigates all 4 bottom tabs, captures `POST /api/v1/analytics/sessions/events/` via Proxyman HAR, and validates headers, `accepted`/`rejected`, and Zod schemas for `session_onboarding`, `session_search`, `session_search_action`, `session_jdp`, `session_jdp_action`, and `session_action`.
