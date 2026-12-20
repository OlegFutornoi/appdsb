# Shift rates — #23604

| Test                         | Command                                                                                           |
| ---------------------------- | ------------------------------------------------------------------------------------------------- |
| All feature cases (dev only) | `TEST_ENV=dev npm run test:api -- tests/api/ds/order-shift-rates --repeat-each=1 --workers=1`     |
| Positive and time boundaries | `TEST_ENV=dev npm run test:api -- tests/api/ds/order-shift-rates/shiftRates.positive.api.spec.ts` |
| Validation and security      | `TEST_ENV=dev npm run test:api -- tests/api/ds/order-shift-rates/shiftRates.negative.api.spec.ts` |

Source: https://redmine.eco-n-tech.co.uk/issues/23604. Latest rule: a local 03:00 instant must be included; start is inclusive and end exclusive.

Specs live in this directory; typed case catalogs, contracts, monetary assertions and API setup/cleanup live exclusively in `support/`.

All cases use `@ds_api @mutating @regression @orders`; fixtures reject environments other than dev. Orders are unique per test and registered for teardown immediately; cleanup failures fail the test. Existing contractors are retained.

Coverage: per-range rates, zero fallback, omission/idempotency, sibling rate isolation, CRM PATCH/PUT edit paths, feed price range, fractional advertised and settled contractor pay, required mobile night/rate fields, empty/partial/full occupancy counters, ordinary and DST 03:00 boundaries, decimal validation, atomic rejected updates and anonymous/contractor mutation denial. HR API is used for setup/read; HR editing UI is outside current task acceptance scope per user clarification.

- **`shiftRates.positive.api.spec.ts` (26 cases):** `[API-SHIFTRATE-001..024]`, `[API-SHIFTRATE-035]` (inherited-rate approved payout), `[API-SHIFTRATE-036]` (partial/full occupancy counters on a night shift).
- **`shiftRates.negative.api.spec.ts` (8 cases):** `[API-SHIFTRATE-025..031]`, `[API-SHIFTRATE-033]` (decimal validation, atomic rollback, anonymous/contractor auth denial, mass-assignment of `is_night`).

Cases 017 and 035 exercise approved and persisted pay with explicit and inherited rates. Case 036 exercises partial and full occupancy on a night shift. Actual overnight/DST settlement remains uncovered. Historical backfill requires pre-deployment and migration evidence (case 034), and cross-tenant coverage requires an isolated second DS company and HR actor (case 032).

Bulk order PATCH may replace shift IDs. Successful-update checks compare exact business state by schedule and use fresh IDs for subsequent writes; rejected-update checks require the full original state, including IDs, to remain unchanged.

The active plan at `plans/active/task-23604.md` records exact execution results and remaining evidence gaps. HR mutation denial and omitted required employee count are not counted as task defects.
