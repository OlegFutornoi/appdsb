# DS `first_feed_viewed` on Deeplink-to-Order Onboarding — Zero-Trust Plan

> **Source of Truth:** Redmine [#23541](https://redmine.eco-n-tech.co.uk/issues/23541) (Status: `QA`, Assignee: Oleg Futornoi, Mobile fix in `1.7.8+378 (staging)`)
> **Plan Mode:** `FULL`
> **Plan Status:** `READY`

## Implementation Status Analysis (Live Verification)

- **Redmine #23541 Summary:** Ad campaigns route new users via AppsFlyer OneLink directly to a vacancy (`https://dospravy.onelink.me/JqYC?deep_link_value=<order_uuid>&deep_link_sub1=order&deep_link_sub2=<category_uuid>`), skipping the feed after onboarding. Previously, the feed loaded in parallel underneath the order screen and fired `first_feed_viewed` to both AppsFlyer and backend DB (`analytics_productevent` via `POST /api/v1/analytics/events/`). Ivan Bilchenko confirmed the bug (`#125065`) and delivered the fix in **`1.7.8+378 (staging)`** (`#125089`): `first_feed_viewed` must only fire when the user actually views the feed (SERP or Map).
- **Backend (`staging` & `dev`) — VERIFIED:** `POST /api/v1/analytics/events/` accepts `onboarding_complete`, `first_feed_viewed`, and `first_order_viewed` (`202 {"accepted": N}`), persists asynchronously to `analytics_productevent` (verified in Django Admin `/analytics/productevent/`), and does **not** auto-synthesize `first_feed_viewed` when `onboarding_complete` + `first_order_viewed` are submitted.
- **Mobile iOS (`com.towork`) — PARTIALLY VERIFIED (NEEDS FRESH INSTALL RUN):** Connected iPhone 12 (`00008101-001955D90291001E`) has `ДоСправи DEV` (`com.towork 1.7.8+379`) installed and pointing to `staging.dospravy.com.ua` (newer than fix build `1.7.8+378`). However, the current install is already onboarded and already emitted `first_feed_viewed` (`943e6300-a435-4f39-aed3-ffdd303df9ac` at `13:57`), so empirical mobile verification of the fix requires deleting and reinstalling `com.towork` from TestFlight (without opening manually) and running `[E2E-ANALYTICS-005]` / `[E2E-ANALYTICS-007]`.

## Goals & Non-Goals

### Goals

- Add full typed API contract, DB persistence (`analytics_productevent`), negative, boundary, and security coverage for `POST /api/v1/analytics/events/` (`onboarding_complete`, `first_feed_viewed`, `first_order_viewed`) in `tests/api/ds/analytics/`.
- Add real-iPhone + Proxyman + Backend DB cross-system E2E tests in `tests/e2e/ds/analytics/` covering:
    1. Deeplink-to-order fresh install -> onboarding -> Order JDP (no `first_feed_viewed`) -> navigate back to Feed (SERP/Map) -> `first_feed_viewed` fires once and does not duplicate on SERP/Map switches.
    2. Organic fresh install (no deeplink) -> onboarding -> Feed (SERP) -> both `onboarding_complete` and `first_feed_viewed` fire once without duplication.
    3. Deeplink-to-order fresh install where user backgrounds/closes the app from JDP without ever viewing the feed -> `onboarding_complete` recorded, `first_feed_viewed` strictly absent (`0` in Proxyman HAR and `0` in `analytics_productevent` DB).
- Keep all specs portable across `dev` and `staging` (auto-blocked on `prod` via `@mutating`), strictly data-driven from `analyticsCatalog.ts`, and synced with `registry:sync`, `wiki:sync`, and `repo:map`.

### Non-Goals (Out of Scope)

- Modifying production/historical AppsFlyer or database records collected before `1.7.8+378` (explicitly excluded by developer comment `#125065`).
- Automating TestFlight app deletion/reinstallation on iOS (TestFlight UI cannot be reliably automated; E2E fresh-install specs enforce a clear precondition guard identical to `[E2E-ANALYTICS-002]`).
- Testing Android builds or DSB (`ua.com.dospravy.business.app`) — `#23541` targets DS (`com.towork`).
- Testing `POST /v1/users/contractor/appsflyer/events/` beyond existing scope — `#23541` product events (`onboarding_complete`, `first_feed_viewed`, `first_order_viewed`) are ingested via `POST /api/v1/analytics/events/` (verified in Django Admin `/analytics/productevent/`).

## Verified Facts (Evidence Ledger)

| Fact / Contract                                                                                                                                                                                                                                                                                                                                                                                                                 | Verification Source / Command                                                    | Status     |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------- | :--------- |
| Redmine `#23541` status `QA`, fix in `1.7.8+378 (staging)`                                                                                                                                                                                                                                                                                                                                                                      | `fetch-redmine-issue.mjs 23541`                                                  | `VERIFIED` |
| `POST /v1/analytics/events/` requires `X-Install-ID` header (`400 {"detail":"X-Install-ID required"}`)                                                                                                                                                                                                                                                                                                                          | Live probe on `staging` & `dev`                                                  | `VERIFIED` |
| `POST /v1/analytics/events/` returns `202 {"accepted": N}` (not `201` as Swagger states)                                                                                                                                                                                                                                                                                                                                        | Live probe on `staging` & `dev`                                                  | `VERIFIED` |
| Client-allowed `event_name`: `onboarding_complete`, `first_feed_viewed`, `first_order_viewed` -> `202`                                                                                                                                                                                                                                                                                                                          | Live probe on `dev`                                                              | `VERIFIED` |
| Backend-authored-only `event_name`: `first_shift_applied`, `af_complete_registration` -> `400` (`is backend-authored only`)                                                                                                                                                                                                                                                                                                     | Live probe on `dev`                                                              | `VERIFIED` |
| Unknown `event_name` (`feed_viewed`, `first_order_click`, `order_viewed`, `shift_applied`, `first_shift_assigned`) -> `400` (`is not a valid choice.`)                                                                                                                                                                                                                                                                          | Live probe on `dev`                                                              | `VERIFIED` |
| `events: []` -> `400 {"events":["events must not be empty"]}`; 51 events -> `400 {"events":["max 50 events per batch"]}`; mixed `[valid, invalid]` -> atomic `400 {"events":[{},{"event_name":[...]}]}`                                                                                                                                                                                                                         | Live probe on `staging` & `dev`                                                  | `VERIFIED` |
| Invalid `occurred_at` -> `400`; invalid `order_id` -> `400 {"events":[{"order_id":["Must be a valid UUID."]}]}`; invalid Bearer JWT -> `401`                                                                                                                                                                                                                                                                                    | Live probe on `dev`                                                              | `VERIFIED` |
| `analytics_productevent` persisted asynchronously in Django Admin `/analytics/productevent/`; submitting `onboarding_complete` + `first_order_viewed` does NOT create `first_feed_viewed`; backend deduplicates both duplicate `event_id` and duplicate `(install, event_name)` (`2x first_feed_viewed` with distinct `event_id`s -> 1 DB row), and mixed `[valid, invalid]` batch rejects atomically (`400`, 0 rows persisted) | Live probe on `staging` & `dev` (`380ffdb4-7d2e-4645-a7eb-2db7cf57376f`: 2 rows) | `VERIFIED` |
| Existing IDs end at `API-ANALYTICS-014` and `E2E-ANALYTICS-004`                                                                                                                                                                                                                                                                                                                                                                 | `docs/test-registry.json` check                                                  | `VERIFIED` |
| Connected iPhone 12 has `com.towork 1.7.8 (379)` targeting `staging.dospravy.com.ua`                                                                                                                                                                                                                                                                                                                                            | `xcrun devicectl` + Proxyman HAR                                                 | `VERIFIED` |
| `shared/api/ds/schemas/analyticsCatalog.ts`, `shared/api/ds/schemas/analytics.schema.ts`, `shared/api/ds/analyticsApi.ts`, `shared/api/common/djangoAdminApi.ts`, `shared/helpers/proxymanCapture.ts`, `shared/helpers/appLifecycle.ts` exist                                                                                                                                                                                   | `read_file`                                                                      | `VERIFIED` |

## Architectural Trade-offs

- **Option A (Chosen):** Extend existing DS analytics SSOT (`analyticsCatalog.ts`, `analytics.schema.ts`, `analyticsApi.ts`, `djangoAdminApi.ts`, `proxymanCapture.ts`, `appLifecycle.ts`) and add dedicated `product-events.{positive,negative}.api.spec.ts` + `ds-deeplink-feed-viewed.{positive,negative}.e2e.spec.ts` inside existing `tests/api/ds/analytics/` and `tests/e2e/ds/analytics/` feature folders.
    - _Pros:_ Zero duplication, reuses Proxyman HAR capture, `DjangoAdminApi` CSRF session, `OrdersApi` dynamic deeplink lookup, `OnboardingScreen` + `HomeScreen` + `VacancyDetailsScreen`, and keeps O(1) catalog maintenance.
    - _Cons:_ Touches 6 shared files (all additive exports, zero breaking changes to existing specs).
- **Option B (Rejected):** Create a separate `tests/api/ds/product-events/` feature folder and inline event arrays in specs.
    - _Why rejected:_ Fragments DS analytics coverage across multiple folders and duplicates `AnalyticsApi` / Proxyman setup.
- **10x Change-Cost & Negative Constraints:** Adding a new product event name or server-only restriction requires editing ONLY `shared/api/ds/schemas/analyticsCatalog.ts`. DO NOT hardcode repeated event name lists inline in `*.spec.ts`, DO NOT hardcode order UUIDs or deeplink URLs in specs (fetch dynamically via `OrdersApi`), and DO NOT use `driver.pause()` or `page.waitForTimeout()`.

## Tasks & Dependency Graph

### T1: Extend Analytics SSOT Catalog, Zod Schemas, API Client & Django Admin Reader `[parallel]`

- **Files:**
    - Modify: `shared/api/ds/schemas/analyticsCatalog.ts`
    - Modify: `shared/api/ds/schemas/analytics.schema.ts`
    - Modify: `shared/api/ds/analyticsApi.ts`
    - Modify: `shared/api/common/djangoAdminApi.ts`
- **Test IDs & Tags:** N/A (shared infrastructure verified by `npm run test:mutation` and T2/T3)
- [x] Step 1: Add `PRODUCT_EVENT_CLIENT_NAMES`, `PRODUCT_EVENT_SERVER_ONLY_NAMES`, `PRODUCT_EVENT_INVALID_NAMES`, and `PRODUCT_EVENTS_MAX_BATCH_SIZE = 50` to `shared/api/ds/schemas/analyticsCatalog.ts`.
- [x] Step 2: Add strict Zod v4 `productEventItemSchema`, `productEventsRequestSchema`, and `productEventsResponseSchema` (`{ accepted: z.number().int().nonnegative() }`) to `shared/api/ds/schemas/analytics.schema.ts`.
- [x] Step 3: Add `sendProductEvents(headers, events)` and `probeProductEventsRaw(headers, body)` to `shared/api/ds/analyticsApi.ts`.
- [x] Step 4: Add `listRecentProductEvents(options?)` and `listProductEventsByInstallId(installId, allowRelogin?)` to `shared/api/common/djangoAdminApi.ts` (using `this.fetchWithNetworkRetry()` for timeout safety) to parse recent `/analytics/productevent/` rows into typed `{ id, eventName, source, installId, osType }[]`.
- [x] Step 5: Verify via: `npm run typecheck && npm run test:mutation`

### T2: Add Positive & Negative Product Events API Specs (`POST /v1/analytics/events/`) `[depends: T1]`

- **Files:**
    - Create: `tests/api/ds/analytics/product-events.positive.api.spec.ts`
    - Create: `tests/api/ds/analytics/product-events.negative.api.spec.ts`
    - Modify: `tests/api/ds/analytics/README.md`
- **Test IDs & Tags:**
    - `[API-ANALYTICS-015]` `@ds_api @smoke @regression @positive @mutating @orders` — Deeplink-to-order payload (`onboarding_complete` + `first_order_viewed` only) persists both events in `analytics_productevent` with strictly ZERO `first_feed_viewed`.
    - `[API-ANALYTICS-016]` `@ds_api @regression @positive @mutating @orders` — Deferred `first_feed_viewed` for the same `X-Install-ID` persists cleanly; verifies BOTH `event_id` retry deduplication AND per-install `(install, first_feed_viewed)` deduplication (2x distinct `event_id`s -> 1 DB row), plus both guest (no JWT) and authenticated (contractor JWT) ingestion.
    - `[API-ANALYTICS-017]` `@ds_api @regression @positive @mutating @orders` — Organic batch (`onboarding_complete` + `first_feed_viewed` + `first_order_viewed` with valid `order_id` UUID) and exact max batch boundary (`50` events) return `202 { accepted }`.
    - `[API-ANALYTICS-018]` `@ds_api @regression @negative @boundary @security @mutating @auth` — Missing `X-Install-ID` (`400`), missing/empty `events` (`400`), missing `event_name` (`400`), batch overflow `51` (`400`), invalid Bearer JWT (`401`), SQLi `X-Install-ID` (`expect([202, 400]).toContain(status)` + zero server info leak).
    - `[API-ANALYTICS-019]` `@ds_api @regression @negative @boundary @mutating @orders` — Data-driven rejection of all `PRODUCT_EVENT_SERVER_ONLY_NAMES` (`backend-authored only`), all `PRODUCT_EVENT_INVALID_NAMES` (`not a valid choice`), mixed `[valid, invalid]` batch atomic `400` rejection (verifying 0 rows persisted), invalid `occurred_at`, and non-UUID `order_id`.
- [x] Step 1: Implement `tests/api/ds/analytics/product-events.positive.api.spec.ts` with Redmine `#23541` URL in `test.describe`.
- [x] Step 2: Implement `tests/api/ds/analytics/product-events.negative.api.spec.ts` with Redmine `#23541` URL in `test.describe`.
- [x] Step 3: Update `tests/api/ds/analytics/README.md` (Run Commands table + coverage).
- [x] Step 4: Verify live on `dev`: `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics/product-events`

### T3: Extend Proxyman & App Lifecycle Helpers + Add Real-iPhone Deeplink `first_feed_viewed` E2E Specs `[depends: T1]`

- **Files:**
    - Modify: `shared/helpers/proxymanCapture.ts`
    - Modify: `shared/helpers/appLifecycle.ts`
    - Create: `tests/e2e/ds/analytics/ds-deeplink-feed-viewed.positive.e2e.spec.ts`
    - Create: `tests/e2e/ds/analytics/ds-organic-feed-viewed.positive.e2e.spec.ts`
    - Create: `tests/e2e/ds/analytics/ds-deeplink-feed-viewed.negative.e2e.spec.ts`
    - Modify: `tests/e2e/ds/analytics/README.md`
- **Test IDs & Tags:**
    - `[E2E-ANALYTICS-005]` `@e2e @ds @smoke @regression @positive @mutating @launch` — (`ds-deeplink-feed-viewed.positive.e2e.spec.ts`) Fresh install launched via live active order OneLink deeplink (`openDeepLink` + Safari/TestFlight alert handling) -> onboarding -> lands on Order JDP (`dismissCoachMarks`) -> resolves fresh iOS `install_id` via Proxyman HAR (if proxy enabled on Slide 1) or newly created Django Admin `analytics_productevent` `onboarding_complete` row -> asserts `onboarding_complete` persisted, `first_feed_viewed` strictly absent (`0` in DB + `0` in Proxyman/best-effort AppsFlyer HAR) -> navigates back to Feed (dismisses SERP tour/tooltip) -> asserts `first_feed_viewed` emitted and persisted once, and does not duplicate on SERP <-> Map switch.
    - `[E2E-ANALYTICS-006]` `@e2e @ds @regression @positive @mutating @launch` — (`ds-organic-feed-viewed.positive.e2e.spec.ts`, isolated spec file for clean fresh-install run) Organic fresh install (no deeplink) -> onboarding -> lands on Feed (SERP) -> asserts both `onboarding_complete` and `first_feed_viewed` persisted once in `analytics_productevent` (and Proxyman HAR when enabled) without duplication on SERP <-> Map switch.
    - `[E2E-ANALYTICS-007]` `@e2e @ds @regression @negative @mutating @launch` — (`ds-deeplink-feed-viewed.negative.e2e.spec.ts`) Fresh install launched via live active order OneLink deeplink -> onboarding -> lands on Order JDP -> user backgrounds (`sendToBackgroundAndResume`) and terminates app (`terminateApp`) without ever visiting Feed/Map -> asserts `onboarding_complete` persisted for the fresh iOS `install_id` and `first_feed_viewed` strictly absent (`0` rows in `analytics_productevent` DB and `0` in Proxyman/best-effort AppsFlyer HAR).
- [x] Step 1: Add `openDeepLink(url, bundleId)` to `shared/helpers/appLifecycle.ts` (using XCUITest `mobile: deepLink`).
- [x] Step 2: Add `captureProductEventsFromProxyman(domain)` (strict Zod parsing for `/v1/analytics/events/`, sanitized URLs, masked headers) and best-effort `captureAppsFlyerEventsFromProxyman()` (never fails on SSL-pinned/empty AppsFlyer traffic) to `shared/helpers/proxymanCapture.ts`.
- [x] Step 3: Implement the 3 isolated E2E spec files with Redmine `#23541` URL in `describe`, dynamic active order deeplink resolution via `@shared/api/common/ordersApi.js`, Django Admin `analytics_productevent` as authoritative DB oracle (eliminating pre-proxy Catch-22), zero raw selectors, safe best-effort `afterEach` proxy teardown, and explicit fresh-install precondition guard.
- [x] Step 4: Update `tests/e2e/ds/analytics/README.md` (Run Commands table with per-spec fresh-install notes + coverage).
- [x] Step 5: Run `npm run registry:sync && npm run wiki:sync && npm run repo:map && npm run verify && npm run test:infra`

## Review Focus (Top Failure Modes)

1. **Async Celery Lag on `analytics_productevent` (`202 Accepted`):** Reading Django Admin immediately after `POST /v1/analytics/events/` can return 0 rows before the worker commits; T2/T3 MUST use `pollUntil()` to wait for expected rows before asserting absence of `first_feed_viewed`.
2. **False Positive on Already-Onboarded iPhone:** Running E2E specs on an already-onboarded install skips onboarding and never triggers `onboarding_complete`/`first_feed_viewed`; T3 MUST assert Slide 1 (`isChooseYourselfDisplayed`) and fail fast with clear TestFlight reinstall instructions.
3. **Hardcoded Deeplink Order UUID Breaking Across Environments:** Hardcoding the ticket's example UUID (`cbb81346-...`) will 404 on `dev`/`staging`; T3 MUST fetch a live active order with populated `deeplink` via `OrdersApi.listCrmOrders({ status: 'active' })`.
4. **Proxy Teardown Leak:** Leaving Dev Tools Proxy enabled after E2E breaks normal device networking; T3 MUST disable proxy in `afterEach`.
5. **Swagger vs Live Contract Drift:** Swagger lists `201` for `/v1/analytics/events/` while live backend returns `202 {"accepted": N}` and `401` on invalid Bearer JWT; T2 MUST assert live-verified status codes and strict Zod schemas.

## Findings & Discovered Weak Spots

- **Weak Spot 1 (Swagger drift):** `POST /v1/analytics/events/` is documented as `201` with empty schema in `ds-openapi.json`, whereas live `dev` & `staging` return `202 {"accepted": N}` and enforce strict `event_name` choices + `max 50 events per batch`.
- **Weak Spot 2 (`X-Install-ID` validation):** Unlike `/v1/analytics/sessions/events/`, `POST /v1/analytics/events/` accepts arbitrary non-UUID strings (e.g. SQLi string `' OR 1=1 --`) in `X-Install-ID` with `202` (safe from SQL injection, no 500 leak, but lacks UUID format validation).
- **Live Mobile Verification Note (2026-12-02 14:55):** Executed `[E2E-ANALYTICS-005]` on freshly reinstalled `com.towork 1.7.8+379` (`staging.dospravy.com.ua`). Caught & fixed 3 real-device/staging integration issues (`crmOrderDetailSchema.form_number` empty string on `staging`, canonical OneLink fallback when `staging` order `deeplink` is empty, and `OnboardingScreen.dismissTestFlightPromptsIfPresent()` priority for TestFlight beta feedback modal). Observed that XCUITest `mobile: deepLink` with `https://dospravy.onelink.me/JqYC?...` did not route the app to Order JDP (app landed on Map Feed with "Введіть свою адресу" tooltip, and Proxyman saw zero `dospravy.onelink.me` hits). To test Universal Link / AppsFlyer UDL on a real iPhone, open the OneLink URL via Safari / Notes (or confirm with mobile dev what custom URL scheme or staging OneLink domain `com.towork` staging uses).
