# API Tests — До Справи (DS)

> Auto-generated from `tests/api/ds/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Швидкі headless API-тести DS на Playwright + Zod v4. Не потребують iPhone.

## Зміст

- [`analytics`](#analytics)
- [`auth`](#auth)
- [`contractor-security-checks`](#contractor-security-checks)
- [`contractors`](#contractors)
- [`crm-invites`](#crm-invites)
- [`crm-logic-v22`](#crm-logic-v22)
- [`crm-shift-queue`](#crm-shift-queue)
- [`feed-calendar`](#feed-calendar)
- [`feed-filters`](#feed-filters)
- [`feed-ranking`](#feed-ranking)
- [`manual-security-check`](#manual-security-check)
- [`order-cancel-guard`](#order-cancel-guard)
- [`order-clone`](#order-clone)
- [`order-deeplink`](#order-deeplink)
- [`order-invite-push`](#order-invite-push)
- [`order-lunch`](#order-lunch)
- [`order-search`](#order-search)
- [`order-shift-calendar`](#order-shift-calendar)
- [`order-shift-rates`](#order-shift-rates)
- [`security`](#security)
- [`security-check`](#security-check)
- [`shift-lifecycle`](#shift-lifecycle)
- [`shift-queue`](#shift-queue)
- [`shift-withdraw`](#shift-withdraw)

---

<a id="analytics"></a>

## DS Product Analytics & Product Events API Tests (`#23465` / `#23500` / `#23541` / `#23713`)

> **Source of Truth:** Redmine [#23465](https://redmine.eco-n-tech.co.uk/issues/23465) (BE), [#23500](https://redmine.eco-n-tech.co.uk/issues/23500) (Mobile), [#23541](https://redmine.eco-n-tech.co.uk/issues/23541) (`first_feed_viewed` on deeplink onboarding), & [#23713](https://redmine.eco-n-tech.co.uk/issues/23713) (open analytics contract for new screens + server-side `session_jdp` bit `32`) — all specs are `@mutating` (auto-blocked on `prod`).
> **Env Prerequisites:** Requires `ADMIN_API_URL`, `DS_CONTRACTOR_PHONE/OTP`, `DS_CONTRACTOR_2_PHONE/OTP`, plus `DJANGO_ADMIN_URL/USER/PASSWORD` (for `last_version` DB verification in `004`/`009`, cancelled-order teardown in `010`, and `analytics_productevent` DB verification in `015`–`019`).

### Run Commands

| Scenario                                       | Command                                                                                                               |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| All DS Analytics API tests (dev)               | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics`                                                    |
| Fast smoke batch & dedup checks (dev)          | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics --tag=@smoke`                                       |
| Positive ingestion & contract suite (dev)      | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics/session-analytics.positive.api.spec.ts`             |
| Shift apply & lifecycle hooks (dev)            | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics/session-apply-analytics.positive.api.spec.ts`       |
| Negative, BVA & rate-limit suite (dev)         | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics/session-analytics.negative.api.spec.ts`             |
| Product Events (`#23541`) all specs (dev)      | `npm run run:tests -- api --env=dev --spec="tests/api/ds/analytics/product-events.*.api.spec.ts"`                     |
| Product Events (`#23541`) positive suite (dev) | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics/product-events.positive.api.spec.ts`                |
| Product Events (`#23541`) negative suite (dev) | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics/product-events.negative.api.spec.ts`                |
| New Screens (`#23713`) positive suite (dev)    | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics/session-analytics-new-screens.positive.api.spec.ts` |
| New Screens (`#23713`) negative suite (dev)    | `npm run run:tests -- api --env=dev --spec=tests/api/ds/analytics/session-analytics-new-screens.negative.api.spec.ts` |

### Coverage

- **`session-analytics.positive.api.spec.ts`** (`@ds_api @smoke/@regression @positive @mutating @orders`):
    - `[API-ANALYTICS-001]` Valid 7-table batch (`install_session`, `session_onboarding`, `session_search`, `session_search_action`, `session_jdp`, `session_jdp_action`, `session_action`) with optional headers (`X-AppsFlyer-ID`, `Authorization`).
    - `[API-ANALYTICS-002]` Same-second distinct `event_id` preservation (including `click_input_keyword` with `data: null`, two `action_type=8` Apply success, two `action_type=4` Click shift), cross-request retry idempotency, and per-event rejection in mixed batches.
    - `[API-ANALYTICS-004]` `install_session` lifecycle (start, end upsert, second end update, late recovery, source/UTM variants) + `analytics_user_installs.last_version` persistence verified via Django Admin.
    - `[API-ANALYTICS-005]` All 20 `session_onboarding` steps (`Show=1` + `Finish=2` + `data.value`) across `Onboarding`, `Serp`, `Map`, `JDP` + retry deduplication.
    - `[API-ANALYTICS-006]` Full `session_search` (`serp`/`map`, `0` results, error/`null`), all 8 `session_search_action` types (incl. `click_on_map` `data.order_id`), `session_jdp` (incl. bit `16` direct open), all 10 `session_jdp_action` types, and `search_id`/`jdp_id` retry idempotency.
    - `[API-ANALYTICS-007]` All 4 `session_action` bottom tab types + `action_id` PK retry idempotency.
    - `[API-ANALYTICS-008]` Exact maximum batch size boundary (`50` events).
- **`session-apply-analytics.positive.api.spec.ts`** (`@ds_api @regression @positive @mutating @orders`):
    - `[API-ANALYTICS-009]` Multi-shift `POST /v1/orders/contractor/shifts/apply/` with `jdp_id` + `X-Session-ID` + bumped `X-App-Version`: verifies `detail` preserved, per-shift `applies[{shift_id, apply_id}]`, immediate `analytics_user_installs.last_version` update on non-analytics request, and same-second `action_type=8` ingestion.
    - `[API-ANALYTICS-010]` Backward-compatible apply without `jdp_id` + CRM order deactivation (`cancelled`) triggering contractor shift transition (`session_apply_status` hook) with full `CleanupRegistry` teardown.
- **`session-analytics.negative.api.spec.ts`** (`@ds_api @regression @negative @boundary @security @mutating @auth`):
    - `[API-ANALYTICS-003]` Missing/SQLi `X-Install-ID` (`400`), batch size `51` overflow (`400`/`422`), and expired-JWT tolerance (`200`/`201`) with zero server info leaks.
    - `[API-ANALYTICS-012]` Duplicate `event_id` within the same batch rejected per-item (`index` + `errors.event_id`) and BE-only/unknown tables (`session_apply`, `session_apply_status`, `nonexistent_table`) rejected individually while valid sibling events succeed.
    - `[API-ANALYTICS-013]` Empty/missing `events` envelope (`400`) and 9 single-fault invalid enum/range/UUID/date cases checked against exact `errors` keys.
    - `[API-ANALYTICS-014]` Per-install `30 req/min` rate limit (`429`) without blocking an independent `X-Install-ID`.
- **`product-events.positive.api.spec.ts`** (`@ds_api @smoke/@regression @positive @mutating @orders` — `#23541`):
    - `[API-ANALYTICS-015]` (`@smoke`) Deeplink-to-order payload (`onboarding_complete` + `first_order_viewed`) returns `202 { accepted: 2 }` and persists both events in `analytics_productevent` with strictly zero `first_feed_viewed`.
    - `[API-ANALYTICS-016]` Deferred `first_feed_viewed` persists once with both `event_id` retry idempotency and per-install `(install, first_feed_viewed)` deduplication across guest and authenticated contractor JWT ingestion.
    - `[API-ANALYTICS-017]` Full organic `PRODUCT_EVENT_CLIENT_NAMES` batch with `order_id` UUID and exact max batch size boundary (`50` events).
- **`product-events.negative.api.spec.ts`** (`@ds_api @regression @negative @boundary @mutating` + `@security @auth` / `@orders` — `#23541`):
    - `[API-ANALYTICS-018]` (`@security @auth`) Missing `X-Install-ID` (`400`), missing/empty `events` (`400`), missing `event_name` (`400`), batch overflow `51` (`400`), invalid Bearer JWT (`401`), and SQLi `X-Install-ID` (`202`/`400`, zero server info leak).
    - `[API-ANALYTICS-019]` (`@orders`) Data-driven rejection of all `PRODUCT_EVENT_SERVER_ONLY_NAMES` (`backend-authored only`) and `PRODUCT_EVENT_INVALID_NAMES` (`not a valid choice`), atomic `400` mixed `[valid, invalid]` batch rejection (verifying `0` rows persisted in DB), invalid `occurred_at` (`400`), and non-UUID `order_id` (`400`).
- **`session-analytics-new-screens.positive.api.spec.ts`** (`@ds_api @mutating @smoke/@regression @positive @orders` — `#23713`):
    - `[API-ANALYTICS-020]` (`@smoke`) Open contract across all 5 updated tables (`session_search` flags `32/64/128` up to `int32` max `2147483647`, `session_search_action` & `session_action` arbitrary `type` up to 32 chars + `data`, `session_jdp` flags `32/64/128`, `session_jdp_action` `action_type: 11, 12, 13, 99, 32767` + `data`) with Zod schema alignment and retry idempotency.
    - `[API-ANALYTICS-021]` (`@regression`) Real active order matrix for MR `!702` (`D1` SB + `<60h`, `D2` SB + `>=144h`, `D3` Non-SB + `<60h`, plus unknown `order_id`) verifying `is_security_check_required` + shift-window preconditions and clean `session_jdp` ingestion (with and without client bit `32`) without 5xx.
- **`session-analytics-new-screens.negative.api.spec.ts`** (`@ds_api @mutating @regression @negative @boundary @security @orders` — `#23713`):
    - `[API-ANALYTICS-022]` BVA, partial-batch isolation & security matrix: empty `""`, whitespace `"   "`, `null`, and 33-char `type` (`errors.type`), `action_type: 0 / -1 / 32768 / 11.5 / null / "invalid_int"` (`errors.action_type`), negative `flags` across all 5 updated tables + `flags: 2147483648` (`errors.flags`), unchanged `session_onboarding` / `session_apply` / `session_apply_status` rejections, mixed valid+invalid batch isolation, and SQLi/XSS payloads in `type`/`data` without 5xx or server info leaks.

---

<a id="auth"></a>

## API — Auth (`tests/api/ds/auth/`)

### Команди запуску

| Тест                                                  | Команда                                                                                 |
| :---------------------------------------------------- | :-------------------------------------------------------------------------------------- |
| Позитивний (логін CRM + Zod-контракт ордерів)         | `npm run run:tests -- --env=dev --spec=tests/api/ds/auth/crm-auth.positive.api.spec.ts` |
| Негативний (невалідні креentials / malformed payload) | `npm run run:tests -- --env=dev --spec=tests/api/ds/auth/crm-auth.negative.api.spec.ts` |
| Усі auth API-тести                                    | `npm run run:tests -- --env=dev --tag=@ds_crm_api,@auth`                                |
| Prod-safe smoke                                       | `npm run run:tests -- --env=prod --tag=@ds_crm_api,@smoke`                              |

### Що покриває

- **`crm-auth.positive.api.spec.ts`** (`[API-AUTH-001]`): авторизація CRM-агента через `POST /v1/users/login/` та отримання списку ордерів із суворою Zod-валідацією.
- **`crm-auth.negative.api.spec.ts`** (`[API-AUTH-002]`, `[API-AUTH-003]`): відхилення невалідних креденшалів (`400/401`), порожніх і некоректних JSON-пейлоадів.

---

<a id="contractor-security-checks"></a>

## DS Contractor Security Checks API (`#23694`)

> **Source of Truth:** Redmine [#23694](https://redmine.eco-n-tech.co.uk/issues/23694)

### Run Commands

| Scenario / Suite           | Command                                                                                                                                 |
| :------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- |
| Full feature (`dev`)       | `npm run run:tests -- api --env=dev --spec=tests/api/ds/contractor-security-checks`                                                     |
| Full feature (`staging`)   | `npm run run:tests -- api --env=staging --spec=tests/api/ds/contractor-security-checks`                                                 |
| Positive specs only        | `npm run run:tests -- api --env=staging --spec=tests/api/ds/contractor-security-checks/contractor-security-checks.positive.api.spec.ts` |
| Negative & RBAC specs only | `npm run run:tests -- api --env=staging --spec=tests/api/ds/contractor-security-checks/contractor-security-checks.negative.api.spec.ts` |
| Single case by ID          | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts tests/api/ds/contractor-security-checks -g API-CSB-011`          |

### Coverage Summary

#### `contractor-security-checks.positive.api.spec.ts`

- `[API-CSB-001]` Empty list for fresh contractor; `POST` `passed` without `check_date` defaults to today and `is_valid=true`.
- `[API-CSB-002]` `POST` `pending` with `check_date`/`comment`, then `PATCH` `pending -> passed -> failed -> passed` preserves `id`.
- `[API-CSB-003]` `PATCH` metadata preserves `status`; `status` + `comment` preserves comment; `status` without `comment` clears comment.
- `[API-CSB-004]` Expired check (`passed` + old `check_date`) checks `valid_until`/`is_valid`, and renewal restores `is_valid=true`.
- `[API-CSB-005]` Applying to an SB shift automatically transitions check to `pending` and clears previous comment.
- `[API-CSB-006]` `PATCH` `status=failed` refuses SB shift while keeping decoy non-SB shift in `applied`.
- `[API-CSB-012]` Multi-company isolation: updating Company A to `failed` leaves Company B check `passed`, `is_valid=true`, and comment untouched.

#### `contractor-security-checks.negative.api.spec.ts`

- `[API-CSB-007]` Data-driven invalid `POST` payloads return `400` without creating a record.
- `[API-CSB-008]` Data-driven invalid `PATCH` payloads return `400`/`404` without mutating the record.
- `[API-CSB-009]` RBAC/BOLA matrix: `anon` → `401`, `contractor`/`hr` → `403` on `GET`/`POST`/`PATCH`.
- `[API-CSB-010]` `DELETE /security-checks/{check_id}/` returns `405` and keeps the record.
- `[API-CSB-011]` Duplicate `POST` for same `(contractor, client)` performs idempotent upsert (`HTTP 200`), preserving `id` without creating a duplicate card.
- `[API-CSB-013]` Cross-contractor BOLA: `PATCH` Contractor B URL with Contractor A's `check_id` returns `404` without mutating Contractor A's check.

---

<a id="contractors"></a>

## API — Contractors Registration (`tests/api/ds/contractors/`)

### Команди запуску

| Тест                                                                   | Команда                                                                                                       |
| :--------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ |
| Позитивний (створення контрактора + max collection BVA)                | `npm run run:tests -- --env=dev --spec=tests/api/ds/contractors/contractor-registration.positive.api.spec.ts` |
| Негативний (BVA, дублікат телефону, не-leaf категорії, type confusion) | `npm run run:tests -- --env=dev --spec=tests/api/ds/contractors/contractor-registration.negative.api.spec.ts` |
| Усі API-тести реєстрації                                               | `npm run run:tests -- --env=dev --tag=@ds_crm_api,@registration`                                              |

### Що покриває

- **`contractor-registration.positive.api.spec.ts`** (`[API-REG-001]`, `[API-REG-007]`): створення контрактора через CRM API з динамічними спеціалізаціями (та граничний кейс — усі затверджені спеціалізації), перевірка збереження в БД і повний cleanup.
- **`contractor-registration.negative.api.spec.ts`** (`[API-REG-002]`..`[API-REG-006]`, `[API-REG-008]`): відсутні обов'язкові поля, граничні довжини імені/міста, дублікат телефону, `null`/type-confusion пейлоади, відхилення не-leaf категорій (Level-0/Level-1).

---

<a id="crm-invites"></a>

## DS CRM Invites API Tests (`#23535`)

### Run Commands

| Scenario / Suite                                   | Command                                                                                               |
| :------------------------------------------------- | :---------------------------------------------------------------------------------------------------- |
| Positive DS CRM Invites API (`staging`)            | `npm run run:tests -- --env=staging --spec=tests/api/ds/crm-invites/crm-invites.positive.api.spec.ts` |
| Negative & Security DS CRM Invites API (`staging`) | `npm run run:tests -- --env=staging --spec=tests/api/ds/crm-invites/crm-invites.negative.api.spec.ts` |
| Full DS CRM Invites API folder (`dev`)             | `npm run run:tests -- --env=dev --spec=tests/api/ds/crm-invites/`                                     |

### Coverage Summary

- **`crm-invites.positive.api.spec.ts`** (`[API-INVITE-001..005]`, `@ds_api`, `@mutating`, `@smoke`/`@regression`, `@positive`, `@orders`):
    - `[API-INVITE-001]` 1-shift CRM invite lifecycle (Accept): CRM + Mobile `invited -> confirmed`, `confirmed_shifts`, `contractor_shifts` creation, decoy precision.
    - `[API-INVITE-002]` Multi-shift CRM invite (4-shift same-day & 5-day multi-day): selective confirm persists exact `confirmed_shifts` in CRM & Mobile.
    - `[API-INVITE-003]` 1-shift & multi-day Decline: `reject_reason` persisted in CRM & Mobile, `confirmed_shifts=[]`, zero `contractor_shifts`.
    - `[API-INVITE-004]` Calendar date-window filtering (`GET /v1/mobile/invites/{id}/shifts/?date_start&date_end`).
    - `[API-INVITE-005]` Multiple concurrent invites isolation (resolving 1st leaves 2nd `invited` and visible).
- **`crm-invites.negative.api.spec.ts`** (`[API-INVITE-006..010]`, `@ds_api`, `@mutating`, `@regression`, `@negative`, `@boundary`/`@security`, `@orders`):
    - `[API-INVITE-006]` OWASP Auth `401`, RBAC `403`, and BOLA/IDOR isolation (Actor B vs Actor A).
    - `[API-INVITE-007]` Payload & Path BVA (invalid UUIDs, actions, empty/nil/foreign `shift_ids`, date filter BVA).
    - `[API-INVITE-008]` Terminal state transition guards (reject confirmed, confirm rejected).
    - `[API-INVITE-009]` Duplicate CRM invite guard (no duplicate CRM records).
    - `[API-INVITE-010]` OWASP fuzzing (SQLi/XSS/oversized payloads in `contractor_id` and `reject_reason`).

---

<a id="crm-logic-v22"></a>

## DS CRM Logic V22 API Tests (`#23352`, `#23538`)

> **Source of Truth:** Redmine [#23352](https://redmine.eco-n-tech.co.uk/issues/23352) & [#23538](https://redmine.eco-n-tech.co.uk/issues/23538) (Release V22). All created test orders are hard-deleted in `finally` via `CleanupRegistry`.

### Run Commands

| Scenario / Suite                                    | Command                                                                                        |
| :-------------------------------------------------- | :--------------------------------------------------------------------------------------------- |
| All CRM Logic V22 tests on PROD (auto hard-delete)  | `npm run run:tests -- api --env=prod --spec=tests/api/ds/crm-logic-v22`                        |
| Read-only migration check only (`API-CRMLOGIC-001`) | `npm run run:tests -- api --env=prod --tag=@prod,@prod_safe --spec=tests/api/ds/crm-logic-v22` |
| All CRM Logic V22 tests on Staging (with cleanup)   | `npm run run:tests -- api --env=staging --cleanup --spec=tests/api/ds/crm-logic-v22`           |

### Coverage Summary

- **`crm-logic-v22.positive.api.spec.ts`**:
    - `[API-CRMLOGIC-001]` (`@prod_safe @smoke`) Verifies `status=cancelled` succeeds and legacy `status=deactivated` returns `0` orders after migration.
    - `[API-CRMLOGIC-002]` (`@mutating`) Verifies empty and occupied (`confirm: true`) order cancellation transitions to `cancelled` and double-cancel does not return `5xx`.
    - `[API-CRMLOGIC-003]` (`@mutating`) Verifies HR can approve a reported 4h shift with `new_time="06:00:00"` (+50% tolerance).
    - `[API-CRMLOGIC-004]` (`@mutating`) Verifies contractor can start an assigned shift 115 minutes after planned start (within the new 2-hour late-start window).
- **`crm-logic-v22.negative.api.spec.ts`**:
    - `[API-CRMLOGIC-005]` (`@mutating @boundary`) Rejects `new_time="07:00:00"` (+75%) on a 4h shift with `400` citing `50%` (not legacy `20%`), and verifies CRM `DELETE /v1/orders/external/{id}/shifts/{shift_id}/` succeeds on an occupied shift.

---

<a id="crm-shift-queue"></a>

## DS CRM Shift Queue API Tests (`#23595`)

> **Source of Truth:** Redmine [#23595](https://redmine.eco-n-tech.co.uk/issues/23595) (related: [#23610](https://redmine.eco-n-tech.co.uk/issues/23610), [#23593](https://redmine.eco-n-tech.co.uk/issues/23593)).

### Run Commands

| Scope / Scenario                              | Command                                                                                                                                                                   |
| :-------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Full CRM Shift Queue API suite (`dev`)        | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/crm-shift-queue/ --repeat-each=1`                                     |
| Backend contract & positive suite (`001–005`) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/crm-shift-queue/crm-shift-queue.positive.api.spec.ts --repeat-each=1` |
| Negative, BVA & OWASP security (`006–009`)    | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/crm-shift-queue/crm-shift-queue.negative.api.spec.ts --repeat-each=1` |
| Full API E2E flow without UI (`010`)          | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/crm-shift-queue/crm-shift-queue.flow.api.spec.ts --repeat-each=1`     |
| Read-only UUID BVA (`@prod_safe`, `007`)      | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api -g "API-CRMQUEUE-007" --repeat-each=1`                                             |

### Coverage Summary

- **`crm-shift-queue.positive.api.spec.ts`** (`@ds_crm_api @mutating @smoke/@regression @positive @orders`):
    - `[API-CRMQUEUE-001]` (`@smoke`) Strict `assigned_count + applications_count > count_employees` filtering (excludes `1+1==2` and `2/5` decoys) for `agent` and own `HR`, plus MR 680 `accepted_contractor_shifts` regression check.
    - `[API-CRMQUEUE-002]` (`@regression`) `date_start`/`date_end` filtering across distinct days (`Day+3`, `Day+4`, far-future `[]`) and `include_past=true` toggle for started shifts (`D5`).
    - `[API-CRMQUEUE-003]` (`@smoke`) `GET /shift-queue/{shift_id}/` FIFO ordering (`created_at` ASC), `is_first_job`, `attendance_percent`, view-only `assigned` row, and real `is_overlapped` detection (`D3`).
    - `[API-CRMQUEUE-004]` (`@smoke`) Reasonless `refuse` (`200`, removes `S_FULL_Q` from queue) and open `assign` (`200`, keeps `S_OPEN_Q` as `is_full=true`).
    - `[API-CRMQUEUE-005]` (`@regression`) 2-step SB flow (`D4`): `security_check` counted in `applications_count`, direct `assign` blocked (`400`), `confirm-security-check` → `applied` → `assign`, `reject-security-check` → `refused` (removed from queue).
- **`crm-shift-queue.negative.api.spec.ts`** (`@ds_crm_api @prod_safe/@mutating @smoke/@regression @negative @boundary/@security @orders`):
    - `[API-CRMQUEUE-006]` (`@smoke`) Full-shift `assign` returns `400` (`maximum number of employees already assigned`) without mutating state.
    - `[API-CRMQUEUE-007]` (`@prod_safe`) Read-only nil/malformed UUID boundary checks (`404`) and `anon`/`badJwt` (`401`) / `contractor` (`403`) guards.
    - `[API-CRMQUEUE-008]` (`@regression`) Date BVA and SQLi/XSS query fuzzing (`400` / `200 []`, zero `5xx` or server leaks).
    - `[API-CRMQUEUE-009]` (`@regression`) Real-ID RBAC/BOLA (`contractor` `403`, cross-tenant HR `404` on list+detail, cross-order `shift_id` mismatch `404`).
- **`crm-shift-queue.flow.api.spec.ts`** (`@ds_crm_api @mutating @smoke @positive @orders`):
    - `[API-CRMQUEUE-010]` Full API end-to-end flow without UI in 2 isolated phases: Phase A (`D2`+`D3` → cleanup), Phase B (`D4` SB-lease + fresh `B` → cleanup).

---

<a id="feed-calendar"></a>

## DS Feed Header Calendar API (`#23555` / `#23573`)

> **Source of Truth:** [Redmine #23555](https://redmine.eco-n-tech.co.uk/issues/23555) | [Redmine #23573](https://redmine.eco-n-tech.co.uk/issues/23573)

### Run Commands

| Scope                             | Command                                                                                                                                               |
| :-------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------- |
| All feed-calendar API tests (dev) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/feed-calendar/`                                   |
| Positive specs only               | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/feed-calendar/feed-calendar.positive.api.spec.ts` |
| Negative & security specs only    | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/feed-calendar/feed-calendar.negative.api.spec.ts` |
| Smoke (`@prod_safe`, read-only)   | `npm run run:tests -- --env=dev --tag=@ds_api,@prod_safe,@smoke,@orders`                                                                              |
| Mutating smoke & regression (dev) | `npm run run:tests -- --env=dev --tag=@ds_api,@mutating,@orders`                                                                                      |
| Staging run                       | `npm run run:tests -- --env=staging --tag=@ds_api,@orders`                                                                                            |

### Coverage Summary

- **`feed-calendar.positive.api.spec.ts`**:
    - `[API-FEEDCAL-001]` (`@prod_safe`, `@smoke`, `@regression`) Validates guest and authenticated contractor access to `GET /v2/orders/order/open/` with `shift_date` omitted vs valid Europe/Kyiv date, enforcing `feedOpenOrdersPageSchema` and Kyiv `date_start` alignment.
    - `[API-FEEDCAL-002]` (`@mutating`, `@smoke`, `@regression`) Seeds a multi-shift order (Day+2 & Day+5) and a Day+2-only order via `OrdersApi` + `CleanupRegistry`, verifying `shift_date` recall/exclusion and per-day `date_start` parity.
    - `[API-FEEDCAL-003]` (`@mutating`, `@regression`) Verifies strict AND composition of `shift_date` with `tags`, `brand`, `category`, `city`, `q`, and `search` (recall, exclusion, and full-row precision).
    - `[API-FEEDCAL-004]` (`@prod_safe`, `@regression`) Confirms empty `200 { count: 0, results: [] }` for non-matching `shift_date` + `q`/`city` with zero fallback.
    - `[API-FEEDCAL-009]` (`@mutating`, `@regression`) Verifies `ordering=date_start` and `ordering=-date_start` sort by the selected `shift_date` shift rather than an earlier shift on another day.
    - `[API-FEEDCAL-010]` (`@mutating`, `@regression`) Verifies Europe/Kyiv night-shift boundary (`23:00 -> 03:00`) matches the start day and excludes the next day.
    - `[API-FEEDCAL-011]` (`@mutating`, `@regression`) Verifies `shift_date` composes via AND with geo-radius (`lat`/`lng`): includes seeded Kyiv order on `Day+3`, excludes `Day+4` decoy, and excludes Kyiv order when queried from Odesa coordinates.
- **`feed-calendar.negative.api.spec.ts`**:
    - `[API-FEEDCAL-005]` (`@prod_safe`, `@regression`) Dynamic `shift_date` BVA: `400` (`shiftDateErrorSchema`) on whitespace, `DD-MM-YYYY`, `Feb 30`, `month 13`, and `"invalid"`; `200` on empty `shift_date=` and valid past/far-future dates (`count=0`), zero 5xx.
    - `[API-FEEDCAL-006]` (`@mutating`, `@regression`, `@negative`, `@security`) OWASP fuzzing (`SQLi`, `XSS`, path traversal, `CRLF`, 10KB payload returning `400`/`414`/`422`) on `shift_date` with `assertNoServerInfoLeak` and zero filter bypass.
    - `[API-FEEDCAL-007]` (`@prod_safe`, `@regression`, `@security`) Enforces rejection (`401`/`403`/`405`) of `POST`/`PUT`/`PATCH`/`DELETE` on `/v2/orders/order/open/?shift_date=...`.
    - `[API-FEEDCAL-008]` (`@prod_safe`, `@regression`, `@security`, `@auth`) MR 677 regression guard: anonymous and invalid-JWT `GET` to `/v1/orders/order/`, `/v1/orders/order/open/`, `/v1/orders/order/{id}/`, and `/v1/orders/order/{id}/shifts/` return `401`, while `GET /v2/orders/order/open/?shift_date=...` stays guest-accessible (`200`).
    - `[API-FEEDCAL-012]` (`@mutating`, `@regression`, `@negative`, `@security`, `@auth`) MR 677 v2 public parity: seeds an active open order via `OrdersApi` + `CleanupRegistry` and verifies guest access (`200`) across `/v2/orders/order/open/`, `/v2/orders/order/{id}/`, and `/v2/orders/order/{id}/shifts/` with non-empty payloads and zero HR PII / QR shift leak.
    - `[API-FEEDCAL-013]` (`@prod_safe`, `@regression`, `@security`, `@auth`) MR 677 BFLA: authenticated Contractor is blocked (`403`) on all 4 v1 order endpoints with zero server info or HR PII leak.
    - `[API-FEEDCAL-014]` (`@prod_safe`, `@regression`, `@security`, `@auth`) MR 677 RBAC & BOLA: CRM Agent gets `200` on all 4 v1 endpoints; HR gets `200` on own-scoped `/v1/orders/order/`, `{id}/`, `{id}/shifts/`, `403` on v1 open, and `404` on Company B detail & shifts.

---

<a id="feed-filters"></a>

## DS Feed Quick Filters API (`#23553`)

> **Source of Truth:** [Redmine #23553](https://redmine.eco-n-tech.co.uk/issues/23553)

### Run Commands

| Scope                            | Command                                                                                                                                             |
| :------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------- |
| All feed-filters API tests (dev) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/feed-filters/`                                  |
| Positive specs only              | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/feed-filters/feed-filters.positive.api.spec.ts` |
| Negative & security specs only   | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/feed-filters/feed-filters.negative.api.spec.ts` |
| Smoke (`@prod_safe`)             | `npm run run:tests -- --env=dev --tag=@ds_api,@smoke,@orders`                                                                                       |
| Staging run                      | `npm run run:tests -- --env=staging --tag=@ds_api,@orders`                                                                                          |

### Coverage Summary

- **`feed-filters.positive.api.spec.ts`**:
    - `[API-FEEDFILTER-001]` Validates `GET /v2/orders/order/feed-filters/` Zod contract, canonical 8-tag ordering (`is_available: false` only for `remote`), and brand parity with open orders.
    - `[API-FEEDFILTER-002]` Verifies HR dictionaries (`order-advantages`, `key-requirements`, `expirience-requirements`) contain all required `#23553` chips.
    - `[API-FEEDFILTER-003]` End-to-end creates & activates tagged vs plain orders and validates recall, precision, and `feed_tags` echo for all 7 available tags (`no_experience`, `night_shift`, `weekend`, `housing`, `own_car`, `reservation`, `teens`).
    - `[API-FEEDFILTER-004]` Verifies multi-tag `AND` intersection (`?tags=housing,night_shift`), multi-brand `OR` union (`?brand=A&brand=B`), and combined `tags + brand + city + category` filtering.
    - `[API-FEEDFILTER-005]` Verifies combined `tags + q` text search recall/precision and empty-set mismatch behavior.
- **`feed-filters.negative.api.spec.ts`**:
    - `[API-FEEDFILTER-006]` Negative & boundary tag params (`remote`, unknown, legacy `minors`, mixed valid+invalid, uppercase, empty, commas-only, whitespace).
    - `[API-FEEDFILTER-007]` Negative & boundary brand params (nonexistent, comma-joined non-splitting, empty, whitespace).
    - `[API-FEEDFILTER-008]` OWASP API security: SQLi/XSS/LIKE-wildcard/oversized fuzzing (zero filter bypass + `assertNoServerInfoLeak`), unauthenticated dictionary `401`, and `405` on mutating methods against `feed-filters`.

---

<a id="feed-ranking"></a>

## DS Open Feed Ranking & Jooble Display API Tests (`#23514`, `#23440`, `#23538`)

> **Source of Truth:** Redmine [#23514](https://redmine.eco-n-tech.co.uk/issues/23514), [#23440](https://redmine.eco-n-tech.co.uk/issues/23440), & [#23538](https://redmine.eco-n-tech.co.uk/issues/23538) (Release V22).

### Run Commands

| Scenario / Suite                           | Command                                                                                   |
| :----------------------------------------- | :---------------------------------------------------------------------------------------- |
| All Feed Ranking tests on PROD (read-only) | `npm run run:tests -- api --env=prod --spec=tests/api/ds/feed-ranking`                    |
| All Feed Ranking tests on Staging          | `npm run run:tests -- api --env=staging --spec=tests/api/ds/feed-ranking`                 |
| Positive smoke only (`API-FEED-001`)       | `npm run run:tests -- api --env=prod --tag=@prod,@smoke --spec=tests/api/ds/feed-ranking` |

### Coverage Summary

- **`feed-ranking.positive.api.spec.ts`** (`@ds_api @prod @regression @positive @prod_safe @orders`):
    - `[API-FEED-001]` (`@smoke`) Validates `GET /v2/orders/order/open/` schema and asserts on PROD that all orders belonging to `FEED_DEPRIORITIZED_CLIENT_ID` (`eca648bf-92d0-429c-b430-6564d45b716c`) appear strictly after all non-ДоСправи orders.
    - `[API-FEED-002]` Verifies mapped Jooble/ДоСправи orders on PROD display real company names (`order_display_company_name`) and valid HTTPS logos or fallback placeholders.
- **`feed-ranking.negative.api.spec.ts`** (`@ds_api @prod @regression @negative @boundary @prod_safe @orders`):
    - `[API-FEED-003]` Data-driven query BVA (`limit=0/-1`, `offset=-1`, invalid `ordering`, empty & 256-char `search`) returns clean `200`/`400` without `500` or server info leaks.

---

<a id="manual-security-check"></a>

## DS Manual Security Check API Tests (`#23593`)

> **Source of Truth:** Redmine [#23593](https://redmine.eco-n-tech.co.uk/issues/23593) (related: [#23302](https://redmine.eco-n-tech.co.uk/issues/23302), [#23556](https://redmine.eco-n-tech.co.uk/issues/23556)).

### Run Commands

| Scenario                               | Command                                                                                                                                    |
| :------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| Full suite (`dev`)                     | `npm run run:tests -- api --env=dev --spec="tests/api/ds/manual-security-check"`                                                           |
| Positive suite only (`dev`)            | `npm run run:tests -- api --env=dev --spec="tests/api/ds/manual-security-check/manual-security-check.positive.api.spec.ts"`                |
| Negative / security suite only (`dev`) | `npm run run:tests -- api --env=dev --spec="tests/api/ds/manual-security-check/manual-security-check.negative.api.spec.ts"`                |
| Smoke tests only (`dev`)               | `npm run run:tests -- api --env=dev --tag=@smoke --spec="tests/api/ds/manual-security-check"`                                              |
| Read-only RBAC/UUID BVA (`@prod_safe`) | `npm run run:tests -- api --env=dev --tag=@prod_safe --spec="tests/api/ds/manual-security-check"`                                          |
| Direct Playwright run (`dev`)          | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api "tests/api/ds/manual-security-check/*.api.spec.ts"` |

### Coverage

- **`manual-security-check.positive.api.spec.ts`** (`@ds_api @mutating @smoke/@regression @positive @orders`):
    - `[API-MANUALSEC-001]` (`@smoke`) Verifies `security_check` blocks direct `assign` (`400`), `POST confirm-security-check` (`200`) transitions strictly to `applied` (verified in shift detail & `apply-requests`), and subsequent `assign` (`200`) transitions to `assigned`.
    - `[API-MANUALSEC-002]` (`@smoke`) Verifies `POST reject-security-check` (`200`) transitions `security_check` strictly to `refused` and blocks subsequent `assign` (`400`).
    - `[API-MANUALSEC-003]` (`@regression`) Multi-shift isolation (`S1`, `S2`) & decoy non-SB order precision (`applied`): confirming `S1` and rejecting `S2` never cross-contaminate sibling or decoy shifts.
- **`manual-security-check.negative.api.spec.ts`** (`@ds_api @prod_safe/@mutating @smoke/@regression @negative @security/@boundary`):
    - `[API-MANUALSEC-004]` (`@smoke`) Assign bypass guard contract (`#23302` / `#23593`): `400` matching `assignSecurityCheckErrorSchema` with shift remaining in `security_check`.
    - `[API-MANUALSEC-005]` (`@regression`) Invalid state transitions & idempotency: non-SB `applied` decoy, double `confirm`, `reject` after `assigned`, and `confirm` after `refused` all return `400`.
    - `[API-MANUALSEC-006]` (`@prod_safe @regression @security`) Read-only OWASP API2/API5 & UUID BVA matrix (`anon` 401, `badJwt` 401, `contractor` 403, `agent` nil/malformed UUID 400/404).
    - `[API-MANUALSEC-007]` (`@regression @security`) Real-shift BFLA (`contractor` 403, HR permission audit), invalid `{action}` BVA (`approve`, `bypass`, empty), and API8 fuzzing with zero `5xx` & zero server leaks.
    - `[API-MANUALSEC-008]` (`@regression @boundary`) Concurrency guard: parallel `confirm` + `reject` and parallel double `confirm` yield `[200, 400]` with consistent final status.

---

<a id="order-cancel-guard"></a>

## Order Cancel & Worked-Shift Deletion Guard (DS API)

> **Source of Truth:** Redmine [#23615](https://redmine.eco-n-tech.co.uk/issues/23615)

### Run Commands

| Scope / Case                             | Command                                                                                                                                                         |
| :--------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full feature suite (`dev`)               | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/order-cancel-guard/`                                        |
| Positive suite (`001`–`008`, `018`)      | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/order-cancel-guard/order-cancel-guard.positive.api.spec.ts` |
| Negative & security suite (`009`–`017`)  | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api tests/api/ds/order-cancel-guard/order-cancel-guard.negative.api.spec.ts` |
| Smoke subset (`@smoke`)                  | `npm run run:tests -- api --env=dev --tag=@ds_api,@smoke,@orders`                                                                                               |
| Read-only prod-safe subset (`014`–`015`) | `npm run run:tests -- api --env=prod --tag=@ds_crm_api,@prod_safe,@orders`                                                                                      |

### Coverage Summary

- **`order-cancel-guard.positive.api.spec.ts`** (`[API-ORDERCANCEL-001]`–`[API-ORDERCANCEL-008]`, `[API-ORDERCANCEL-018]`):
    - `cancelled` & `deactivated` status matrix across all unstarted (`applied`, `security_check`, `assigned`, `auto_assigned`, past-start `assigned`) vs protected (`working`, `paused`, `completed`, `reported`, `agreed`, `compliance`, `miss_work`) & already-cancelled (`rejected`, `refused`, `withdrawn`) statuses + `ContractorShiftTransition` audit integrity (`Order deactivated`).
    - Edge orders (empty, worked-only, applied-only, `paused`, same contractor multi-shift, pushless contractor resilience with empty device list).
    - Live `working` (`pause -> resume -> stop -> report -> agreed`) and `paused` (`resume -> stop -> report -> compliance`) continuation on cancelled orders with active-order control parity.
    - Allowed deletion of unprotected shifts (`empty`, `applied`, `assigned`, `refused`, `204`) and `PUT` time updates on worked shifts.
    - Concurrent `start` vs `cancel` race (`[API-ORDERCANCEL-018]`): verifies consistent final state (`working` with `200` or `refused_auto` with `400/409`, zero `5xx`).
- **`order-cancel-guard.negative.api.spec.ts`** (`[API-ORDERCANCEL-009]`–`[API-ORDERCANCEL-017]`):
    - `confirm: true` contract (`400` on missing or string `"true"`), double-cancel idempotency, HR cancel block (`403`).
    - Direct `DELETE` shift block (`409`) across all 7 protected statuses, on cancelled orders, and on mixed shifts (`agreed` + `assigned`).
    - Atomic `PATCH /v1/orders/external/{id}/` rollback (`400`, preserving `short_description` and co-removed free shifts).
    - OWASP API2/API5/API8 (`401` unauthenticated, `403` Contractor BFLA on real order, `400` SQLi/XSS/enum BVA, `404` nil/malformed UUID BVA).

---

<a id="order-clone"></a>

## DS Order Clone API Tests (`#23572`)

> **Source of Truth:** Redmine [#23572](https://redmine.eco-n-tech.co.uk/issues/23572) (`POST /v1/orders/order/{id}/clone/` preserves `is_open`).

### Run Commands

| Scenario                                             | Command                                                                                      |
| :--------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| Full suite (`dev`)                                   | `npm run run:tests -- api --env=dev --spec=tests/api/ds/order-clone`                         |
| Full suite (`staging`)                               | `npm run run:tests -- api --env=staging --spec=tests/api/ds/order-clone`                     |
| Prod regression (`@prod` positive + negative)        | `npm run run:tests -- api --env=prod --tag=@prod --spec=tests/api/ds/order-clone`            |
| Prod read-only security/boundary only (`@prod_safe`) | `npm run run:tests -- api --env=prod --tag=@prod,@prod_safe --spec=tests/api/ds/order-clone` |
| Smoke only (`API-CLONE-001`)                         | `npm run run:tests -- api --env=prod --tag=@prod,@smoke --spec=tests/api/ds/order-clone`     |

### Coverage

- **`order-clone.positive.api.spec.ts`** (`@ds_api @mutating @smoke/@regression @positive @orders`):
    - `[API-CLONE-001]` (`@prod @smoke`) Clones an open order (`is_open: true`) via `POST /v1/orders/order/{id}/clone/`, verifies `is_open: true`, `name`, `client`, `category`, `addresses`, `hourly_rate`, and `shifts` count are preserved, activates both, and asserts both appear in CRM open orders and `DS_CONTRACTOR_1_PHONE` open feed.
    - `[API-CLONE-002]` (`@prod @regression`) Clones a private order (`is_open: false`), verifies it stays hidden from contractor open feed, and confirms it appears in contractor offers after creating a CRM invite (`POST /v1/orders/order/{id}/invites/`).
    - `[API-CLONE-006]` (`@regression`, non-`@prod`) Clones an open order from both `active` and `paused` statuses and verifies `is_open: true` and core business fields are preserved in each case.
- **`order-clone.negative.api.spec.ts`** (`@ds_api @regression @negative @security @orders`):
    - `[API-CLONE-003]` (`@prod @prod_safe @security`) OWASP `API2:2023`: Unauthenticated and malformed JWT `POST /v1/orders/order/{id}/clone/` both return `401` without server info leaks.
    - `[API-CLONE-004]` (`@prod @prod_safe @security`) OWASP `API5:2023` BFLA: Contractor and HR tokens receive `401`/`403` on CRM clone endpoint.
    - `[API-CLONE-005]` (`@prod @prod_safe @negative`) Boundary: Non-existent and malformed UUIDs return `404`/`400` without `500` or server info leaks.
    - `[API-CLONE-007]` (`@mutating @security`, non-`@prod`) OWASP `API3:2023` Mass Assignment: injected body overrides (`is_open: false`, `status: 'active'`, `hourly_rate: 1`, `name`) are ignored or rejected on clone.

---

<a id="order-deeplink"></a>

## DS Order Deeplink API Tests (`#23513`, `#23584`)

> **Source of Truth:** Redmine [#23513](https://redmine.eco-n-tech.co.uk/issues/23513) & [#23584](https://redmine.eco-n-tech.co.uk/issues/23584) (`OrderWithAssigned.deeplink` on `GET /v1/orders/order/` and `GET /v1/orders/order/{id}/`).

### Run Commands

| Scenario / Suite                        | Command                                                                             |
| :-------------------------------------- | :---------------------------------------------------------------------------------- |
| All Order Deeplink API tests (`dev`)    | `npm run run:tests -- --env=dev --grep="API-DEEPLINK"`                              |
| Positive smoke & lifecycle only (`dev`) | `npm run run:tests -- --env=dev --grep="API-DEEPLINK-00[1-4]"`                      |
| Negative, BVA & security only (`dev`)   | `npm run run:tests -- --env=dev --grep="API-DEEPLINK-00[5-8]"`                      |
| Read-only `@prod_safe` subset (`dev`)   | `npm run run:tests -- --env=dev --tag=@ds_crm_api,@prod_safe --grep="API-DEEPLINK"` |

### Coverage Summary

- **`order-deeplink.positive.api.spec.ts`**
    - `[API-DEEPLINK-001]` Validates OneLink format (`https://dospravy.onelink.me/JqYC`, `deep_link_value === id`, `deep_link_sub1 === "order"`, `deep_link_sub2 === category`) across exported active orders.
    - `[API-DEEPLINK-002]` Verifies 1:1 `deeplink` parity between `GET /v1/orders/order/` and `GET /v1/orders/order/{id}/` for both exported and unexported (`""`) orders.
    - `[API-DEEPLINK-003]` (`@mutating`) Full E2E lifecycle: creates a fresh order (`moderation` → `""`), triggers Netpeak export while non-active (verifies excluded from CSV & `deeplink === ""`), activates it (`active` before export → `""`), triggers `NETPEAK_ORDERS_CSV_URL` (verifies CSV OneLink + 1:1 API parity), triggers a 2nd export (verifies immutability), archives the order (verifies excluded from CSV while persisted `deeplink` is retained forever), and cleans up via `CleanupRegistry`.
    - `[API-DEEPLINK-004]` Verifies non-active orders always return `typeof deeplink === "string"` (never `null`/`undefined`).
- **`order-deeplink.negative.api.spec.ts`**
    - `[API-DEEPLINK-005]` (`@mutating`) Verifies `deeplink` is `readOnly` — client-supplied phishing/XSS/oversized payloads in `POST`/`PATCH /v1/orders/external/` (both HR and Agent actors) are never persisted.
    - `[API-DEEPLINK-006]` (`@mutating`) Verifies unauthenticated list (`401`), invalid Bearer token (`401`), and Contractor JWT (`403`/`404`) auth & RBAC boundaries.
    - `[API-DEEPLINK-007]` (`@mutating`) Path `{id}` BVA & SQLi/path-traversal matrix (non-UUID, `0`, `-1`, non-existent UUID, 256-char ID, SQLi, path traversal) returns clean `400`/`404` without `500` or server info leaks.
    - `[API-DEEPLINK-008]` (`@prod_safe`) Query parameter BVA (`limit=0/-1/10000`, `offset=-1`, invalid `status`/`is_open`) returns clean `200`/`400` without `500`.

---

<a id="order-invite-push"></a>

## DS Order Invite Push API Tests (`#23678`)

### Run Commands

| Scenario / Suite                                  | Command                                                                                                       |
| :------------------------------------------------ | :------------------------------------------------------------------------------------------------------------ |
| Positive Order Invite Push API (`dev`)            | `npm run run:tests -- --env=dev --spec=tests/api/ds/order-invite-push/order-invite-push.positive.api.spec.ts` |
| Negative & Security Order Invite Push API (`dev`) | `npm run run:tests -- --env=dev --spec=tests/api/ds/order-invite-push/order-invite-push.negative.api.spec.ts` |
| Full Order Invite Push API folder (`dev`)         | `npm run run:tests -- --env=dev --spec=tests/api/ds/order-invite-push/`                                       |

### Coverage Summary

- **`order-invite-push.positive.api.spec.ts`** (`[API-INVPUSH-001..002]`, `@ds_api`, `@mutating`, `@smoke`/`@regression`, `@positive`, `@orders`):
    - `[API-INVPUSH-001]` Verifies `POST /v1/orders/order/{id}/invites/` (`order_invite`) across iOS legacy (`1.7.0`), Android legacy (`1.7.0`), Android target (`1.8.0`), multi-device (`ios + android`), and pushless (`0` devices) contractor topologies, plus decoy exclusion.
    - `[API-INVPUSH-002]` Verifies control non-`order_invite` flow (`change-status -> active` on open vacancy triggering `new_job` push) succeeds cleanly with active iOS + Android devices.
- **`order-invite-push.negative.api.spec.ts`** (`[API-INVPUSH-003]`, `@ds_api`, `@mutating`, `@regression`, `@negative`, `@boundary`, `@security`, `@orders`):
    - `[API-INVPUSH-003]` Verifies unauthenticated `401`, contractor BFLA `403`, invalid/nil UUID `404`, duplicate invite guard (`409`, single CRM invite row), and invalid `device_uid` payloads (`400`, zero `500`/stack leaks).

---

<a id="order-lunch"></a>

## DS Order Lunch API

### Run Commands

| Scenario                                 | Command                                                                                                                                     |
| :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------ |
| Current contract and security suite, dev | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts --project=api tests/api/ds/order-lunch/ --grep-invert API-LUNCH-007` |
| Paid lunch persistence, dev              | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts --project=api tests/api/ds/order-lunch/ --grep API-LUNCH-002`        |
| Authentication checks                    | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts --project=api tests/api/ds/order-lunch/ --grep API-LUNCH-011`        |

### Coverage Summary

Redmine [#23601](https://redmine.eco-n-tech.co.uk/issues/23601) and [#23602](https://redmine.eco-n-tech.co.uk/issues/23602).

- API-LUNCH-001/002 cover default, unpaid and paid values across creation and order details.
- API-LUNCH-003/004 cover API duration boundaries, cloning and editing.
- API-LUNCH-005/006 compare automatic activation against single-field changes.
- API-LUNCH-008 checks that invalid PATCH values are rejected without changing the order. API-LUNCH-010 checks invalid duration and boolean inputs on POST. API-LUNCH-011–014 cover authentication, authorization, mass assignment and malformed input.
- API-LUNCH-007 retains a historical shift-cost assertion pending the clarification recorded in the task plan.

---

<a id="order-search"></a>

## DS CRM Order Search API Tests (`#23536`, `#23538`, `#23585`)

> **Source of Truth:** Redmine [#23536](https://redmine.eco-n-tech.co.uk/issues/23536), [#23538](https://redmine.eco-n-tech.co.uk/issues/23538), & [#23585](https://redmine.eco-n-tech.co.uk/issues/23585).

### Run Commands

| Scenario / Suite                                      | Command                                                                                   |
| :---------------------------------------------------- | :---------------------------------------------------------------------------------------- |
| All CRM Order Search tests on Dev (incl. `@mutating`) | `npm run run:tests -- api --env=dev --spec=tests/api/ds/order-search`                     |
| All CRM Order Search tests on Staging                 | `npm run run:tests -- api --env=staging --spec=tests/api/ds/order-search`                 |
| PROD-safe read-only suite (`@prod`)                   | `npm run run:tests -- api --env=prod --spec=tests/api/ds/order-search`                    |
| Positive smoke only (`API-ORDERSEARCH-001`)           | `npm run run:tests -- api --env=prod --tag=@prod,@smoke --spec=tests/api/ds/order-search` |

### Coverage Summary

- **`order-search.positive.api.spec.ts`**:
    - `[API-ORDERSEARCH-001]` (`@prod @prod_safe @smoke`) CRM Agent searches `GET /v1/orders/order/?search=...` by order title, address (street/city), and `client.name` — verifies **both Recall and Precision** (every returned order matches the query).
    - `[API-ORDERSEARCH-002]` (`@prod @prod_safe`) Non-matching search returns `0` items + Sales role search (recall & precision) when configured.
    - `[API-ORDERSEARCH-004]` (`@prod @prod_safe`) Case-insensitive, substring, whitespace-trimmed, multi-word search, pagination offset consistency (`offset=0` vs `offset=2`), and combined `search` + `status` filter.
    - `[API-ORDERSEARCH-005]` (`@mutating`, non-`@prod`) Deterministic field isolation: seeds an order with disjoint unique tokens (`AqaTitle*`, `AqaStreet*`, `AqaCity*`) + HR company name, proves independent exact indexing per field, and cleans up via `CleanupRegistry`.
    - `[API-ORDERSEARCH-007]` (`@prod @prod_safe`) Combined `search + is_open=true + status` (`active`, `archived`, multi-status `active`+`paused`, and `date_end_from`/`date_end_to`) strict AND recall & precision (`#23585`).
    - `[API-ORDERSEARCH-008]` (`@mutating`, non-`@prod`) Deterministic `#23585` guard: seeds 3 orders sharing one unique token with `is_open=true` in `active`, `paused`, and `cancelled` statuses and verifies strict per-status isolation.
- **`order-search.negative.api.spec.ts`**:
    - `[API-ORDERSEARCH-003]` (`@prod @prod_safe`) Safe BVA (empty, whitespace, 1-char, 256/512-char, non-matching UUID), AuthN (`401` on missing/malformed JWT), and Contractor JWT role-scoping (no `5xx`, no leaks, no draft/deleted/archived CRM orders).
    - `[API-ORDERSEARCH-006]` (`@mutating`, non-`@prod`) Security & filter-bypass checks: SQLi, XSS, special chars must return `0` results; LIKE wildcards (`%`, `_`) must never match orders without literal `%`/`_`; invalid pagination returns clean `200`/`400` without leaks.
    - `[API-ORDERSEARCH-009]` (`@prod @prod_safe`) Filter BVA combined with `search`: invalid `status` enum, invalid `is_open` boolean, malformed/inverted/future `date_end_from`/`date_end_to` return clean `200`/`400` without `5xx` or server info leaks (`#23585`).

---

<a id="order-shift-calendar"></a>

## DS Order Shift Calendar API Tests

> Redmine [#23609](https://redmine.eco-n-tech.co.uk/issues/23609)

### Run Commands

| Scenario / Suite                                        | Command                                                                                                                                             |
| :------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full Order Shift Calendar API Suite (`dev`)             | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts tests/api/ds/order-shift-calendar/`                                          |
| Positive Suite (`[API-SHIFTCAL-001]`..`004`)            | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts tests/api/ds/order-shift-calendar/order-shift-calendar.positive.api.spec.ts` |
| Negative & Security Suite (`[API-SHIFTCAL-005]`..`008`) | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts tests/api/ds/order-shift-calendar/order-shift-calendar.negative.api.spec.ts` |
| Prod-Safe Auth/BFLA/BVA Probe (`[API-SHIFTCAL-007]`)    | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts --grep "API-SHIFTCAL-007"`                                                   |

### Coverage Summary

- **Positive (`order-shift-calendar.positive.api.spec.ts`):**
    - `[API-SHIFTCAL-001]` Multi-day batch apply persistence and `date_start`/`date_end` gap & post-overnight `Day+12` empty filtering.
    - `[API-SHIFTCAL-002]` 60h security check `can_apply` gating, `is_security_check_required=false` negative control, and CRM confirm unlock lifecycle.
    - `[API-SHIFTCAL-003]` 3-status (`assigned`, `applied` free, `applied` full) + same-day mixed-status `shifts/my/` parity and Actor A/B BOLA isolation.
    - `[API-SHIFTCAL-004]` Day vs evening vs overnight `is_night` classification boundaries.
- **Negative & Security (`order-shift-calendar.negative.api.spec.ts`):**
    - `[API-SHIFTCAL-005]` Mixed `<60h + >=60h` batch apply atomic `400` rejection with zero partial creation.
    - `[API-SHIFTCAL-006]` Duplicate re-apply to already-confirmed/pending/queued shifts rejected with `400`.
    - `[API-SHIFTCAL-007]` Pure `@prod_safe` OWASP API2 (`401` anon/invalid JWT), API5 (`403` HR/CRM BFLA), and nil/malformed UUID BVA.
    - `[API-SHIFTCAL-008]` Inactive-order BOLA apply rejection, BVA payloads, and OWASP API8 SQLi/XSS fuzzing.

---

<a id="order-shift-rates"></a>

## Shift rates — #23604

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

---

<a id="security"></a>

## API — OWASP Security (`tests/api/ds/security/`)

### Команди запуску

| Тест                                              | Команда                                                                                                  |
| :------------------------------------------------ | :------------------------------------------------------------------------------------------------------- |
| Безпека авторизації (401, BFLA, SQLi/XSS fuzzing) | `npm run run:tests -- --env=dev --spec=tests/api/ds/security/auth-security.negative.api.spec.ts`         |
| Безпека реєстрації (OTP bypass, BFLA, fuzzing)    | `npm run run:tests -- --env=dev --spec=tests/api/ds/security/registration-security.negative.api.spec.ts` |
| Усі security-тести                                | `npm run test:api:security`                                                                              |

### Що покриває

- **`auth-security.negative.api.spec.ts`** (`[API-SEC-001]`..`[API-SEC-003]`): блокування анонімного доступу (`401`), BFLA (JWT контрактора не має доступу до CRM), стійкість login/OTP до SQLi/XSS/oversized без `500` і витоку stack trace.
- **`registration-security.negative.api.spec.ts`** (`[API-SEC-004]`..`[API-SEC-006]`): перевірка неможливості обходу OTP при реєстрації, BFLA на CRM-ендпойнтах контракторів, fuzzing-стійкість.

---

<a id="security-check"></a>

## DS Security Check Logic API Tests (`#23556`)

> **Source of Truth:** Redmine [#23556](https://redmine.eco-n-tech.co.uk/issues/23556) (linked FE: [#23557](https://redmine.eco-n-tech.co.uk/issues/23557), MR [!672](https://gitlab.com/Rybak/towork-python-django/-/merge_requests/672)).

### Run Commands

| Scenario                               | Command                                                                                                                             |
| :------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------- |
| Full suite (`dev`)                     | `npm run run:tests -- api --env=dev --spec="tests/api/ds/security-check"`                                                           |
| Positive suite only (`dev`)            | `npm run run:tests -- api --env=dev --spec="tests/api/ds/security-check/security-check.positive.api.spec.ts"`                       |
| Negative / security suite only (`dev`) | `npm run run:tests -- api --env=dev --spec="tests/api/ds/security-check/security-check.negative.api.spec.ts"`                       |
| Smoke tests only (`dev`)               | `npm run run:tests -- api --env=dev --tag=@smoke --spec="tests/api/ds/security-check"`                                              |
| Read-only RBAC/BOLA (`@prod_safe`)     | `npm run run:tests -- api --env=dev --tag=@prod_safe --spec="tests/api/ds/security-check"`                                          |
| Direct Playwright run (`dev`)          | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=api "tests/api/ds/security-check/*.api.spec.ts"` |

### Coverage

- **`security-check.positive.api.spec.ts`** (`@ds_api @mutating @smoke/@regression @positive @orders`):
    - `[API-SECCHECK-001]` (`@smoke`) Multipart `PATCH /v1/companies/company/{id}/` persistence, partial `PATCH` preservation of unset fields, `GET` verification, and `GET /v1/companies/company/external/{hrUserId}/` own HR bootstrap returning all 3 security fields.
    - `[API-SECCHECK-002]` (`@regression`) `POST /v1/orders/external/` inheritance of company security defaults verified via HR & CRM agent detail endpoints, plus `POST /v1/orders/order/{id}/clone/` preserving all 3 fields.
    - `[API-SECCHECK-003]` (`@regression`) Order-level overrides: `is_security_check_required: false` overriding company `true` (`can_apply: true` on `+2h`), partial contact override (`security_name` with `security_contact: ""`), and `PATCH /v1/orders/external/{id}/` toggling security fields.
    - `[API-SECCHECK-004]` (`@smoke`) Security-check lifecycle through the contractor `v2` endpoint with near-term shifts and a `+110h` shift, which allows for a weekend before the working-hour cutoff.
    - `[API-SECCHECK-009]` (`@smoke`) During a Kyiv weekend, verifies `can_apply` immediately before, at, and after 60 weekday hours from Monday 00:00, plus rejected and successful applications.
- **`security-check.negative.api.spec.ts`** (`@ds_api @prod_safe/@mutating @smoke/@regression @negative @security/@boundary`):
    - `[API-SECCHECK-005]` (`@prod_safe @regression @security`) OWASP API1/API2/API5 RBAC & BOLA matrix on `/v1/companies/company/{id}/` (`anon` 401, `hr` 403, `contractor` 403) and `/v1/companies/company/external/{hrUserId}/` (`agent` 403, `contractor` 403, `anon` 200 without `security_name`/`security_contact`).
    - `[API-SECCHECK-006]` (`@mutating @smoke @security`) Public data-leak regression guard (Journal #125370): recursive check confirming zero `security_name`/`security_contact` keys or sentinel values across all 6 public `v1`/`v2` endpoints for both `anon` and `contractor`.
    - `[API-SECCHECK-007]` (`@mutating @regression @boundary`) 60-hour enforcement & atomic mixed-batch rejection: `+2h`, `+59h`, and mixed `[+2h, +110h]` batches return `400` matching `applySecurityErrorSchema` with zero contractor shifts created.
    - `[API-SECCHECK-008]` (`@mutating @regression @boundary`) BVA & API8 fuzzing on `PATCH /v1/companies/company/{id}/`: 256-char `security_name` -> `400`, invalid boolean -> `400`, nil UUID -> `404`, SQLi/XSS/traversal probes -> zero `5xx` & zero server info leaks, with full company-state restoration.

---

<a id="shift-lifecycle"></a>

## API — Shift Lifecycle (`tests/api/ds/shift-lifecycle/`)

### Команди запуску

| Тест                                                                                            | Команда                                                                                                             |
| :---------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------ |
| Повний позитивний цикл зміни (залишити дані в HR)                                               | `npm run run:tests -- --env=dev --spec=tests/api/ds/shift-lifecycle/full-shift-flow.positive.api.spec.ts`           |
| Повний позитивний цикл зміни + автоочистка контрактора й ордера                                 | `npm run run:tests -- --env=dev --cleanup --spec=tests/api/ds/shift-lifecycle/full-shift-flow.positive.api.spec.ts` |
| Базові негативні / FSM / RBAC перевірки (`[API-SHIFT-002]`)                                     | `npm run run:tests -- --env=dev --spec=tests/api/ds/shift-lifecycle/shift-lifecycle.negative.api.spec.ts`           |
| Створення ордера BVA + Cross-Company IDOR (`[API-SHIFT-003..004]`)                              | `npm run run:tests -- --env=dev --spec=tests/api/ds/shift-lifecycle/order-creation.negative.api.spec.ts`            |
| Модерація RBAC + невалідні статуси (`[API-SHIFT-005]`)                                          | `npm run run:tests -- --env=dev --spec=tests/api/ds/shift-lifecycle/moderation.negative.api.spec.ts`                |
| Конкурентність, переповнення слоту та минула зміна (`[API-SHIFT-006..008]`)                     | `npm run run:tests -- --env=dev --spec=tests/api/ds/shift-lifecycle/apply-concurrency.negative.api.spec.ts`         |
| Призначення, `withdraw` після `assign`, `refuse` під час `working` (`[API-SHIFT-009]`)          | `npm run run:tests -- --env=dev --spec=tests/api/ds/shift-lifecycle/assignment.negative.api.spec.ts`                |
| Невалідні переходи зміни + зловживання `add-time` (`[API-SHIFT-010..011]`)                      | `npm run run:tests -- --env=dev --spec=tests/api/ds/shift-lifecycle/shift-transit.negative.api.spec.ts`             |
| Імутабельність після `agreed`, BOLA/IDOR між контракторами, BVA оцінок (`[API-SHIFT-012..013]`) | `npm run run:tests -- --env=dev --spec=tests/api/ds/shift-lifecycle/confirmation-security.negative.api.spec.ts`     |
| Усі API-тести змін (паралельно з `--cleanup`)                                                   | `npm run run:tests -- --env=dev --cleanup --tag=@ds_api,@orders`                                                    |

> Таймінги (`SHIFT_START_OFFSET_MINUTES`, `SHIFT_DURATION_HOURS`, `SHIFT_DAYS_COUNT`, `SHIFT_WORK_HOLD_SECONDS`) налаштовуються централізовано в `config/shiftTestConfig.ts` або через `.env`.

### Що покриває

- **`full-shift-flow.positive.api.spec.ts`** (`[API-SHIFT-001]`): швидкий наскрізний цикл без iPhone (3 реальні спеціалізації контрактора → HR створює вакансію → CRM модерує → відгук → HR підтверджує → старт/15 с/стоп/на перевірку → HR підтверджує `agreed` → аудит сповіщень `contractor_shift_applied`, `shift_needs_approval`, білінгу, лічильників профілю та `--cleanup`).
- **`shift-lifecycle.negative.api.spec.ts`** (`[API-SHIFT-002]`): блокування відгуку на немодероване замовлення (`400`), дубля відгуку (`400`), невалідних FSM-переходів (`start` до `assign`, `agreed` до `report`, `report` до `stop`) та RBAC-викликів контрактором (`403`).
- **`order-creation.negative.api.spec.ts`** (`[API-SHIFT-003]`, `[API-SHIFT-004]`): BVA створення замовлення (минула дата, `amount=0`, від'ємна ставка, не-leaf категорія, порожній `order_time`) та cross-company IDOR (спроба HR створити ордер для чужої компанії).
- **`moderation.negative.api.spec.ts`** (`[API-SHIFT-005]`): блокування самоактивації ордера HR (`403`), невалідного enum статусу та відгуку на `paused`-замовлення.
- **`apply-concurrency.negative.api.spec.ts`** (`[API-SHIFT-006]`..`[API-SHIFT-008]`): паралельний race condition на відгук (`Promise.all`), переповнення 1-місного слоту (`amount=1`), відгук на минулу зміну.
- **`assignment.negative.api.spec.ts`** (`[API-SHIFT-009]`): `withdraw` після `assigned`, `refuse` під час `working`.
- **`shift-transit.negative.api.spec.ts`** (`[API-SHIFT-010]`, `[API-SHIFT-011]`): невалідні переходи `transit` (`pause` з `assigned`, подвійний `start`/`stop`/`report`, `resume` з `working`) та BVA на `add-time`.
- **`confirmation-security.negative.api.spec.ts`** (`[API-SHIFT-012]`, `[API-SHIFT-013]`): імутабельність після `agreed` (подвійний `agreed`, перехід `agreed → compliance`, невалідний рейтинг `-1`/`6`) та BOLA/IDOR між контракторами.

---

<a id="shift-queue"></a>

## DS Mobile Shift Queue API Tests (`#23610` / `#23595`)

### Run Commands

| Scope / Scenario                                 | Command                                                                                         |
| :----------------------------------------------- | :---------------------------------------------------------------------------------------------- |
| Full Shift Queue API suite (`dev`)               | `npx playwright test tests/api/ds/shift-queue/ --repeat-each=1`                                 |
| Positive contract & queue transitions (`@smoke`) | `npx playwright test tests/api/ds/shift-queue/shift-queue.positive.api.spec.ts --repeat-each=1` |
| Negative, BVA & OWASP security                   | `npx playwright test tests/api/ds/shift-queue/shift-queue.negative.api.spec.ts --repeat-each=1` |
| Read-only UUID BVA (`@prod_safe`)                | `npx playwright test tests/api/ds/shift-queue/ -g "API-QUEUE-005" --repeat-each=1`              |

### Coverage Summary

- **`shift-queue.positive.api.spec.ts`**
    - `[API-QUEUE-001]` Verifies `count_employees`, `assigned_count`, `applications_count`, and `is_full` across `GET /v2/orders/order/{id}/shifts/`, `GET /v1/orders/order/{id}/shifts/`, and `GET /v1/orders/order/{id}/` for both authenticated and anonymous callers.
    - `[API-QUEUE-002]` Verifies counter isolation across free (`0/2`), partial (`1/2`), and full (`1/1`) shifts, confirming assigned contractors are excluded from `applications_count`.
    - `[API-QUEUE-003]` Verifies applying to a full shift succeeds without over-assignment (`assigned_count` stays `1`) and increments `applications_count` so the next caller sees queue `#2`.
    - `[API-QUEUE-004]` Verifies withdrawing a queued application decrements `applications_count` back to `0` while keeping `assigned_count=1` and `is_full=true`.
- **`shift-queue.negative.api.spec.ts`**
    - `[API-QUEUE-005]` Nil and malformed order UUID boundary checks on `v2` and `v1` shift endpoints (`400`/`404`, zero `5xx`, zero server leaks).
    - `[API-QUEUE-006]` Duplicate apply to the same full shift never returns `5xx` and never double-increments `applications_count`.
    - `[API-QUEUE-007]` Malformed/inverted `date_start`/`date_end` BVA and SQLi/XSS query fuzzing on `/v2/orders/order/{id}/shifts/`.
    - `[API-QUEUE-008]` OWASP API2/API5/AP-010 audit confirming anonymous `/v2/orders/order/{id}/shifts/` leaks zero HR contacts, contractor phones/IDs, or `accepted_contractor_shifts`.

---

<a id="shift-withdraw"></a>

## DS Shift Withdraw & CRM Withdrawn Apply Requests API Tests (`#23335`, `#23538`, `#23571`)

> **Source of Truth:** Redmine [#23335](https://redmine.eco-n-tech.co.uk/issues/23335), [#23538](https://redmine.eco-n-tech.co.uk/issues/23538) (Release V22), and [#23571](https://redmine.eco-n-tech.co.uk/issues/23571) (Release V23). All created test orders are hard-deleted in `finally` via `CleanupRegistry`.

### Run Commands

| Scenario / Suite                                                     | Command                                                                                                                   |
| :------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------ |
| All Shift Withdraw tests on DEV                                      | `npm run run:tests -- api --env=dev --spec=tests/api/ds/shift-withdraw`                                                   |
| CRM Withdrawn Apply Requests Positive (`API-WITHDRAW-004..006`, dev) | `npm run run:tests -- api --env=dev --spec=tests/api/ds/shift-withdraw/crm-withdrawn-apply-requests.positive.api.spec.ts` |
| CRM Withdrawn Apply Requests Negative (`API-WITHDRAW-007..008`, dev) | `npm run run:tests -- api --env=dev --spec=tests/api/ds/shift-withdraw/crm-withdrawn-apply-requests.negative.api.spec.ts` |
| Contractor Withdraw tests on PROD (auto hard-delete)                 | `npm run run:tests -- api --env=prod --spec=tests/api/ds/shift-withdraw`                                                  |
| Contractor Withdraw Positive (`API-WITHDRAW-001..002`)               | `npm run run:tests -- api --env=staging --cleanup --spec=tests/api/ds/shift-withdraw/shift-withdraw.positive.api.spec.ts` |
| Contractor Withdraw Negative & BOLA (`API-WITHDRAW-003`)             | `npm run run:tests -- api --env=staging --cleanup --spec=tests/api/ds/shift-withdraw/shift-withdraw.negative.api.spec.ts` |

### Coverage Summary

- **`shift-withdraw.positive.api.spec.ts`** (`@ds_api @prod @regression @positive @mutating @orders`):
    - `[API-WITHDRAW-001]` Contractor withdraws unconfirmed shift (`applied` → `withdrawn`), verifies removal from `GET /v1/orders/apply-requests/`, and confirms re-apply succeeds.
    - `[API-WITHDRAW-002]` Batch withdraw on 2-shift apply request withdraws unconfirmed shift while keeping already-`assigned` shift untouched.
- **`shift-withdraw.negative.api.spec.ts`** (`@ds_api @prod @regression @negative @boundary @mutating @orders`):
    - `[API-WITHDRAW-003]` Rejects empty `reason_id` (`400`), cross-contractor BOLA (`403`/`404`), and withdraw on already-`assigned` shift (`400`).
- **`crm-withdrawn-apply-requests.positive.api.spec.ts`** (`@ds_crm_api @mutating @regression @positive @orders`):
    - `[API-WITHDRAW-004]` Verifies `include_withdrawn` truthy/falsy flag matrix (`1`/`true`/`True` vs default/`0`/`false`/`FALSE`/`yes`/empty) and `withdrawn_at` contract semantics across full and partial withdraw groups.
    - `[API-WITHDRAW-005]` Verifies full-withdraw card `POST /v1/orders/apply-requests/{uuid}/dismiss/` (`200`, `{apply_request, hidden: true}`), idempotent repeat (`200`), unchanged `withdrawn` status, and re-apply creating a new visible `applied` group.
    - `[API-WITHDRAW-006]` Verifies partial-withdraw group remains intact and confirming remaining `applied` shifts leaves the `withdrawn` shift untouched.
- **`crm-withdrawn-apply-requests.negative.api.spec.ts`** (`@ds_crm_api @mutating @regression @negative @boundary @security @orders`):
    - `[API-WITHDRAW-007]` Enforces RBAC & endpoint boundaries: HR ignores `include_withdrawn=1` (no `withdrawn`, no `withdrawn_at`) and gets `403` on `dismiss`; unauthenticated requests return `401`; `GET /v1/orders/open-shift/{contractor_id}/open/?include_withdrawn=1` ignores flag.
    - `[API-WITHDRAW-008]` Rejects `dismiss` on partial card (`400`), archived order (`404` + hidden from list), malformed/unknown UUID (`400`/`404`), and `PATCH open-shift` refusing a `withdrawn` shift (`400`).

---
