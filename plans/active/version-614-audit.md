# Release V4 · Version 614 — evidence audit

> **Source of Truth:** [Redmine · open version 614](https://redmine.eco-n-tech.co.uk/projects/fora/issues?fixed_version_id=614&set_filter=1&status_id=o) · 19 Dec 2026 · APPDS `b208a9b`
>
> **HOLD — release readiness is unconfirmed.** [Editable Excalidraw map](version-614.excalidraw) · [Verification plan](task-614.md) · [Spec inventory](#spec-inventory)
>
> All 13 issues are accounted for. **9 active** (2 with unresolved failures from 18 Dec, 4 with incomplete regression evidence, 2 API smoke only, 1 without a dedicated test), **3 superseded feature scopes**, **1 deployment ticket**. None of the nine has complete, build-specific acceptance evidence here. This does not imply nine product defects.

## Block 2 update · 19 Dec

[Staging findings and outstanding checks](task-614.md#block-2-staging-check) · [25 case results](version-614-block-2.json). **24 passed, 1 expected failure, 3 excluded.** No full release rerun. The historical counts below remain unchanged.

- #23580 — Manager/deputy progress, auto-assigned state and cancellation confirmed. Flag off, premature celebration accepted. Backfill, foreign company and scheduler remain open.
- #23591 — Live system rejection, reason and exact counter changes confirmed. Invalid date returned **500 instead of 400**. A cancelled application disappears from the list while the funnel retains one loss.
- #23575 — Auto-assigned denied. HR comment validation, save and duplicate prevention confirmed. [Star instead of numeric score](version-614-rating-cell.png) after reload. Real scheduled auto-confirmation remains open.

## Staging onboarding flag · 19 Dec

Enabled the Constance flag. The staging API returned `onboarding_checklist.business: true` and HR-ONBOARD-001 passed on desktop and mobile layouts. [Stage check](task-614.md#staging-onboarding-flag--19-dec-2026)

## #23614 staging retest · 19 Dec

**16 passed, 5 failed, 3 excluded.** Confirmation succeeded in both CRM cases, but the amount cell still showed `– ₴`. The former 500/404 did not recur in the exercised paths. The three API failures were the tenant scope assertion, test OTP setup and an invalid legacy snapshot. Separate checks verified the tenant catalog and the closed-month guard. [Retest details](task-614.md#23614-staging-retest--19-dec)

## AQATEST rate follow-up · 19 Dec

The pizza baker category rate was 0 UAH/hour during the original check. After the catalog rate reached 100 UAH/hour, the API calculated 200 UAH for the same two-hour scenario and CRM test 003 passed. CRM test 006 passed on a traced rerun after intermittent HTTP 500 responses in the first attempt. [Store rates and retest](task-614.md#23614--aqatest-rate-follow-up)

## Decision by ticket

The counts below reproduce the 18 Dec staging record. They describe runner outcomes, not the fraction of requirements verified. Each test is assigned to one owner, including the paired onboarding tickets.

| Ticket                                                  | Scope                    | Recorded green / total | What still needs evidence                                                                                                              |
| ------------------------------------------------------- | ------------------------ | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| [#23614](https://redmine.eco-n-tech.co.uk/issues/23614) | Shift control · partial  | 18/24                  | Paid scenarios passed on retest. Intermittent CRM 500 did not recur in the traced run. Seeded archive test hit OTP.                    |
| [#23635](https://redmine.eco-n-tech.co.uk/issues/23635) | DEMO · failed            | 24/29                  | Fix or explain four tenant/seed/invite failures. Decide the global uniqueness exception separately. Prove isolation with a live event. |
| [#23348](https://redmine.eco-n-tech.co.uk/issues/23348) | Onboarding UI · partial  | 2/3                    | Flag enabled and live test passed in the 19 Dec retest. Remaining live flows are tracked in V4-008.                                    |
| [#23580](https://redmine.eco-n-tech.co.uk/issues/23580) | Onboarding API · partial | 6/6                    | Verify pre-release backfill, foreign company and actual scheduled jobs.                                                                |
| [#23591](https://redmine.eco-n-tech.co.uk/issues/23591) | Dashboard · partial      | 15/15¹                 | Fix invalid-date 500. Verify null reason, permit exclusion and full UI filters.                                                        |
| [#23575](https://redmine.eco-n-tech.co.uk/issues/23575) | Rating · partial         | 7/7                    | Confirm expected numeric display and verify rating after scheduled auto-confirmation.                                                  |
| [#23656](https://redmine.eco-n-tech.co.uk/issues/23656) | Campaign API · smoke     | 4/4²                   | Missing date/location rules, populated report and workbook, agent and tenant isolation, mobile contract and unchanged billing.         |
| [#23667](https://redmine.eco-n-tech.co.uk/issues/23667) | App update · smoke       | 1/1                    | Same-ID API response only. Verify launch, delivery, audience, store, retry, logout and deployment order.                               |
| [#23679](https://redmine.eco-n-tech.co.uk/issues/23679) | CRM promotion · missing  | 0 tests                | Verify the approved four-step flow, conflicts, status locks, report and read-only agent.                                               |

### What the numbers support

- **Inventory verified on 19 Dec.** Both Redmine queries (open and all statuses) returned the same 13 IDs. Compared descriptions, journals and related decisions with the registry, spec bodies and Playwright discovery. `--list` found **89 unique tests in 20 files** (74 API, 12 CRM, 3 HR). The old 84/17 subtotal omitted five smoke cases in three files. No native mobile test in this set.
- **18 Dec staging record** — 77 green + 12 failed. ¹ [DSB-DASH-029](../../tests/api/dsb/dashboard/pending-rejected.negative.api.spec.ts#L151) declares `test.fail(true)` before authentication. A green runner result can hide the expected failure or an earlier error. At most 76 ordinary passes in the record. The 19 Dec retest confirmed HTTP 500. Journal 125668 treats this as minor.
- **19 Dec local evidence** — `logs/compact-last.log` at 14:16 Kyiv reported five smoke passes with retries disabled, without build/environment identification. ² The last imported records for these 89 IDs in `logs/flake-history.json` were **73 passed / 4 flaky / 12 failed**, with all four promo IDs flagged. [Importer](../../scripts/flake-tracker.mjs#L54) aggregates by ID and stamps import time. This is neither a fresh 89-test run nor proof of four retries in the five-test run. No full candidate report was available. This snapshot predates the targeted block 2 retest. The compact log is overwritten by the next command. Its five IDs were DSB-APPVER-001 and DSB-PROMO-001–004 (5.8 s).
- **Release record** — [126343](https://redmine.eco-n-tech.co.uk/issues/23689#note-2) confirms FE on stage. [126391](https://redmine.eco-n-tech.co.uk/issues/23689#note-3) reports success for shift control, dashboard, rating and onboarding. It omits DEMO, campaigns and push. [126469](https://redmine.eco-n-tech.co.uk/issues/23689#note-4) requests production deployment. Obtain the actual BE/FE revisions, migration state, flags and dated retest before reconciling these claims with the failures.

### Where existing automated checks stop

- **#23614** — [126310](https://redmine.eco-n-tech.co.uk/issues/23614#note-16) lists `3d699fc`, `4b4bd67`, `6e9500b`. Verify equivalent changes on stage even after the dev sign-off. Archive **tab** stays in scope. Archive **action** and invite restrictions are excluded by 126309. API 004 can accept an empty intersection, 005 needs exact timestamps across list/detail/status, 018 lacks supervisor. UI 003/006 need persisted amounts and rejection after fixing the earlier assertion. Add rejected/paused approvals.
- **#23635** — [126365](https://redmine.eco-n-tech.co.uk/issues/23635#note-9) and attachments 30634–30635 require the full DEMO journey, Django superuser seed/reset and credential rotation, ordinary staff denial, job, billing, R2R and mail isolation. Verify the sales handover (URL, secure access and data inventory) without copying credentials. [Earlier baseline](task-23635.md) had 8/9 positive vs 5/9 in this run. Verify active tenant and moderation fixtures first. DEMO-011 expects Nyva true and Sad false, while the guide describes instant HR publication at Nyva and moderation at Sad. Establish flag semantics before calling this a defect. DEMO-005 stops at invite. DEMO-011/012 may lack a real shared actor. ISO-014 accepts a broad delete result, 015 misses refuse, [016](../../shared/helpers/dsbTenantIsolationHelpers.ts#L1067) reads notifications over HTTP without a successful live WebSocket control, 017 lacks the successful admin flow. ISO-011 is a real recorded failure despite its label.
- **#23591** — [126114](https://redmine.eco-n-tech.co.uk/issues/23591#note-15) distinguishes permits from applications. [126151](https://redmine.eco-n-tech.co.uk/issues/23591#note-16) records dev success. CRM 009/011/015 use mocks. Seed pending, HR, admin, agent and automatic rejection with null/non-null reason and a foreign store. Reconcile exact counts and rows.
- **#23575** — [125659](https://redmine.eco-n-tech.co.uk/issues/23575#note-4) and [125666](https://redmine.eco-n-tech.co.uk/issues/23575#note-6) distinguish mandatory UI comments at 1–4 from optional API comments. SHIFT-006 only exercises applied and assigned. Verify 5 without comment and unchanged rating after a duplicate.
- **#23580 / #23348** — use [125431](https://redmine.eco-n-tech.co.uk/issues/23348#note-9) and the newer contract in 125662/125759. 125661 reports the flag off by default. Verify the intended rollout separately. API-ONBOARD-004 covers deputy progress and a group control. 005 explicitly accepts premature celebration. Check the four CTA destinations, 30 s refresh throttle, collapse until login, no-review role, completion once and persistence on desktop and mobile web. [#23640](https://redmine.eco-n-tech.co.uk/issues/23640#note-1) is an unversioned notification translation proposal, separate from checklist acceptance.
- **#23656 / #23679** — [126089](https://redmine.eco-n-tech.co.uk/issues/23656#note-5) governs the API including read-only Django support. PROMO-001 loops over at most one result and may skip details. 002 covers a future campaign with zero shifts and checks XLSX headers. 003 checks unauthenticated/contractor access. 004 checks three invalid requests. Use [126292](https://redmine.eco-n-tech.co.uk/issues/23679#note-4) as approved in [126318](https://redmine.eco-n-tech.co.uk/issues/23679#note-6). The screenshots are examples. [#23671 · 126396](https://redmine.eco-n-tech.co.uk/issues/23671#note-5) belongs to **609**. Per-shift UI in the picker remains undecided. Keep the API v2 mixed-date assertion for 614.
- **#23667** — [APPVER-001](../../tests/api/dsb/app-version/app-version.positive.api.spec.ts#L35) posts a synthetic iOS UID twice and checks the returned ID/version. Teardown sends DELETE without checking its result. [#23382 · 126466](https://redmine.eco-n-tech.co.uk/issues/23382#note-23) belongs to **609** and adds a deployment dependency. Verify BE support before mobile 1.1.0 (production duplicate-device 400 reported on 17 Dec). Check both OSs, background, cold start, signed out, wrong-store fallback, network retry on return, single registration, logout removal and admin readback. Signed-out iOS was untested there. Linked #23317 returned 403. No independent Figma comment access was available. Decisions above use Redmine.

## Spec inventory

Historical marks below indicate runner outcomes only. Open items under smoke describe the full acceptance scope still to prove, including cases sampled by smoke.

### `#23635` — Створення і тестування тенанта для DEMO сейлзам в інших країнах

- **URL:** https://redmine.eco-n-tech.co.uk/issues/23635
- **Status:** `Ready for Stage` | **Notes:** Journal `#126365` (MR 176/188/191) closed data leaks (`Tenant.is_demo`, open catalog requires auth, shared contractor `ContractorHomeLocation`, notifications/WS scoped by tenant, Django Admin seed/reset for «Озерний торг»). Journal `#126438`: regression verified across both tenants.
- **Automated Tests (29 tests / 3 files — `staging` run: 24/29 PASS, 5 FAIL):**
    - [ ] `tests/api/dsb/demo-tenant/demo-tenant.positive.api.spec.ts` (9): 5/9 PASS; `DSB-DEMO-001`, `002`, `005`, `011` FAIL on `staging` (active tenant resolved to `"Фора Аутсорсинг 1"`, invite criteria mismatch, `Липова нива` `hr_moderation=false`)
    - [x] `tests/api/dsb/demo-tenant/demo-tenant.negative.api.spec.ts` (3): `DSB-DEMO-008`, `010`, `013` (3/3 PASS on `staging`)
    - [ ] `tests/api/dsb/demo-tenant/demo-tenant-isolation.negative.api.spec.ts` (17): 16/17 PASS; `DSB-ISO-011` Fail-By-Design (known global name/phone/email collisions)

### `#23614` — [FE][BE] Контроль змін для Адміна тенанта: погодження невідпрацьованих змін і внесення часу

- **URL:** https://redmine.eco-n-tech.co.uk/issues/23614
- **Status:** `Ready for Stage` | **Notes:** Journal `#126309` (MR `!190`) fixed Tenant Admin `403` on shift CRUD, past-ended `working`/`paused` in `not_worked=true`, and list/detail/status parity (`reported_at`, `confirmation_deadline`, `is_not_worked`). Note `invites/` intentionally kept open (`#22243`); `archive/` deferred to separate task. Journal `#126331`: verified on `dev`.
- **Automated Tests (24 tests / 4 files — `staging`: API 14/18 PASS, Web CRM 4/6 PASS):**
    - [ ] `tests/api/dsb/shift-control/shift-control.positive.api.spec.ts` (10): 7/10 PASS; `DSB-SHIFTCTRL-001` (foreign client check), `002` (HTTP `500` on `GET /v1/users/agent/orders/`), `003` (`404` on shift detail) FAIL on `staging`
    - [ ] `tests/api/dsb/shift-control/shift-control.negative.api.spec.ts` (8): 7/8 PASS; `DSB-SHIFTCTRL-014` (`GET /v1/tenants/billing/snapshots/` schema mismatch) FAIL on `staging`
    - [ ] `tests/web/dsb/crm/specs/shift-control/shift-control.positive.web.spec.ts` (4): 2/4 PASS; `DSBCRM-SHIFTCTRL-003`, `006` FAIL (`"– ₴"` displayed instead of shift amount after confirmation)
    - [x] `tests/web/dsb/crm/specs/shift-control/shift-control.negative.web.spec.ts` (2): `DSBCRM-SHIFTCTRL-004`..`005` (2/2 PASS on `staging`)

### `#23591` — [Admin] Дашборд «Зміни»: відхилені відгуки у воронці та таблиці

- **URL:** https://redmine.eco-n-tech.co.uk/issues/23591
- **Status:** `Ready for Stage` | **Notes:** Updated requirements in Journal `#125883`–`#126016` added `Статус` (merged `Чекає`/`Відхилено`), `Користувач`, and `Причина відміни` (`rejected_by.reason`). Journal `#126151`: verified on `dev`. Known minor bug (`#125668`): invalid date `2026-02-30` returns `500` instead of `400` (tracked by `DSB-DASH-029`).
- **Automated Tests (15 tests / 4 files — `staging`: 15/15 runner green incl. one expected-failure marker):**
    - [x] `tests/api/dsb/dashboard/pending-rejected.positive.api.spec.ts` (5): `DSB-DASH-012`..`015`, `028` (5/5 PASS on `staging`)
    - [x] `tests/api/dsb/dashboard/pending-rejected.negative.api.spec.ts` (4): `DSB-DASH-016`..`018`, `029` (4/4 runner green including the expected-failure marker)
    - [x] `tests/web/dsb/crm/specs/dashboard/pending-rejected.positive.web.spec.ts` (3): `DSBCRM-DASH-007`..`009` (3/3 PASS on `staging`)
    - [x] `tests/web/dsb/crm/specs/dashboard/pending-rejected.negative.web.spec.ts` (3): `DSBCRM-DASH-010`..`011`, `015` (3/3 PASS on `staging`)

### `#23580` + `#23348` — [BE][FE][Business] Чек-лист онбордингу у WorkSpace для керуючих

- **URLs:** https://redmine.eco-n-tech.co.uk/issues/23580 (BE), https://redmine.eco-n-tech.co.uk/issues/23348 (FE)
- **Status:** `Ready for Stage` | **Notes:** Tested together (`#23580` Journal `#125761`). Old format (`current_step`, `step_status`, `reason`) replaced by `steps.{step}.{done, available}`, `started`, `celebration_seen`. Feature flag `onboarding_checklist.business` controls UI visibility. Minor open note: `POST celebration_seen` returns `200` even at 0% (`#125844`). Open subtask `#23640` (`In Progress`): add translation for a message.
- **Automated Tests (9 tests / 4 files — `staging`: API 6/6 PASS, Web HR 2/3 PASS):**
    - [x] `tests/api/dsb/onboarding/onboarding.positive.api.spec.ts` (4): `API-ONBOARD-001`, `002`, `004`, `006` (4/4 PASS on `staging`)
    - [x] `tests/api/dsb/onboarding/onboarding.negative.api.spec.ts` (2): `API-ONBOARD-003`, `005` (2/2 PASS on `staging`)
    - [ ] `tests/web/dsb/hr/specs/onboarding-checklist/onboarding-checklist.positive.web.spec.ts` (2): `HR-ONBOARD-002` PASS; `HR-ONBOARD-001` FAIL (`onboarding_checklist.business` feature flag is `false` on `staging`)
    - [x] `tests/web/dsb/hr/specs/onboarding-checklist/onboarding-checklist.negative.web.spec.ts` (1): `HR-ONBOARD-003` (1/1 PASS on `staging`)

### `#23575` — для підтвердженої зміни пропонується поставити оцінку, але бекенд її не приймає

- **URL:** https://redmine.eco-n-tech.co.uk/issues/23575
- **Status:** `Ready for Stage` | **Notes:** Journal `#125659` (MR `!159`) & `#125666`: rating `agreed` shift without prior rating succeeds (`200`), keeps `status=agreed`, records `control_name`/`control_phone`; duplicate rating returns `400`; `applied`/`assigned`/`auto_assigned` still blocked (`400`, no `agreed` in error text).
- **Automated Tests (7 tests / 2 files — `staging`: 7/7 PASS):**
    - [x] `tests/api/dsb/shift-lifecycle/rate-agreed-shift.positive.api.spec.ts` (3): `DSB-SHIFT-003`..`005` (3/3 PASS on `staging`)
    - [x] `tests/api/dsb/shift-lifecycle/rate-agreed-shift.negative.api.spec.ts` (4): `DSB-SHIFT-006`..`009` (4/4 PASS on `staging`)

---

## Active scopes with smoke or no tests

### `#23656` — [BE] Промоушен магазинів Part 2: розділ «Реклама / Просування» і рекламні кампанії для локацій

- **URL:** https://redmine.eco-n-tech.co.uk/issues/23656
- **Status:** `QA` | **Notes:** Replaces old feature requirements in `#23522`, `#23523`, `#23574`. MR `!169` (Journal `#126089`). Related FE `#23679` & Mobile `#23671`.
- **Smoke Tests Added (branch `task-v4-smoke`, 4/4 PASS on `staging`):**
    - [x] `tests/api/dsb/promo-campaigns/promo-campaigns.positive.api.spec.ts` (`DSB-PROMO-001`, `DSB-PROMO-002`, `@prod`, `@smoke`)
    - [x] `tests/api/dsb/promo-campaigns/promo-campaigns.negative.api.spec.ts` (`DSB-PROMO-003`, `DSB-PROMO-004`, `@prod`, `@smoke`)
- **Requirements Checklist (to cover with API tests):**
    - [ ] CRUD endpoints under `/api/v1/tenants/promo-campaigns/`: `GET /` (pagination `limit`/`offset`, filters `status`, `search`), `POST /`, `GET /<id>/`, `PATCH /<id>/`, `DELETE /<id>/` (only before start).
    - [ ] Activation endpoints: `POST /<id>/activate/` and `POST /<id>/deactivate/`.
    - [ ] Fields & validation: `name`, `description`, `date_from`/`date_to` (`YYYY-MM-DD`, Europe/Kyiv inclusive), `reward_type` (`cashback_bonus`), `reward_value`, `badge_text` (max **40 chars**), `client_ids` (**1–100** locations; `PATCH` replaces full list).
    - [ ] Derived fields in response: `status` (`scheduled` / `active` / `finished` / `disabled`), `locations_count`, `shifts_count`.
    - [ ] Date/location overlap guard: same location cannot be in 2 campaigns on overlapping dates (`400` with `conflicts` list).
    - [ ] Status-based edit restrictions (`400` on violation):
        - `scheduled` (before start): all fields editable; deletable; re-activatable.
        - `active` (during campaign): only `name`, `description`, extend `date_to`, add locations (cannot change reward, badge, `date_from`, or remove locations); cannot delete, only deactivate.
        - `disabled` (after start): only `name`, `description`; cannot re-activate.
        - `finished`: nothing editable.
    - [ ] Campaign report: `GET /<id>/report/` (`limit`/`offset`, `totals` with shift count, hours, amount per currency as strings) & `GET /<id>/report/export/` (XLSX).
    - [ ] Report boundary logic: only confirmed shifts where contractors saw the badge (stops at deactivation timestamp; newly added locations include only shifts started after addition).
    - [ ] Does NOT alter base rates, shift cost, billing, dashboard, or hot-offer `+10%`.
    - [ ] App API v2 parity (feed, order detail, invites, and each shift): `is_campaign_promo` (bool), `promo_badge_text` (string|null), `promo_campaign` (`{id, reward_type, reward_value, badge_text}`|null) — visible **even before campaign start**.
    - [ ] RBAC & tenant isolation: only Tenant Admin can create/edit/toggle/delete; Agent is read-only (`403` on mutations); other tenants & contractors blocked (`403`/`404`).

### `#23679` — [FE] Промоушен магазинів Part 2: розділ «Реклама / Просування» на сторінці Адміна

- **URL:** https://redmine.eco-n-tech.co.uk/issues/23679
- **Status:** `QA` | **Notes:** Paired FE for `#23656`. Per Journal `#126318`, releasing as implemented — follow the discrepancy table from Journal `#126292`!
- **Requirements Checklist (to cover with Playwright Web CRM tests):**
    - [ ] Sidebar navigation item «Реклама / Просування» opens campaigns list with columns: name, status (`scheduled`/`active`/`finished`/`disabled`), period, `locations_count`, `shifts_count` («Змін»); pagination, status filter, search.
    - [ ] 4-step create/edit wizard with live badge preview: `name`, `description` (Step 1), date-only period (`YYYY-MM-DD`), 1–100 locations multi-select, reward type (only «кешбек») + value, `badge_text` (max **40 chars** with counter). No draft button (only «Запустити кампанію»).
    - [ ] Actions: activate / deactivate; delete available only before start.
    - [ ] Status-based disabled fields matching `#23656` rules.
    - [ ] Validation error display (field-level `400`) and overlapping-location `conflicts` list (location + campaign).
    - [ ] Report page: shifts table (date, location, address, full name, phone, employee number, hours, rate, currency, cost, condition) + totals + XLSX «Вивантажити» button.
    - [ ] RBAC UI: Tenant Admin sees full controls; Agent sees read-only view (action buttons hidden).
    - [ ] Known approved deviations vs Figma (Journal `#126292`/`#126318`): no draft status, only `cashback_bonus`, date-only period, 40-char limit (not 30), has `description` & `shifts_count`, no column sorting, no copy button.

### `#23667` — [BE] Пуш про оновлення застосунку: перехід у App Store / Google Play + відправка app_version

- **URL:** https://redmine.eco-n-tech.co.uk/issues/23667
- **Status:** `Ready for Stage` | **Notes:** Originally `[Mobile Business]`, renamed to `[BE]` in Journal `#126070` and moved from 609 to 614. Track BE acceptance separately from mobile integration. Relates to `#23382` (BE push sending command). **Note:** mostly mobile push/store redirect + `app_version` registration in `POST /api/v1/notifications/uids/`.
- **Smoke Tests Added (branch `task-v4-smoke`, 1/1 PASS on `staging`):**
    - [x] `tests/api/dsb/app-version/app-version.positive.api.spec.ts` (`DSB-APPVER-001`, `@prod`, `@smoke`)
- **Requirements Checklist (API + Mobile):**
    - [ ] Push payload handling (`data.target = "app_update"`, `data.params` JSON string containing `store_url` — parsed safely).
    - [ ] Correct push copy: title «Вийшло оновлення ДоСправи», body «Оновіть застосунок, щоб усе працювало швидко і без збоїв. Це займе хвилину.».
    - [ ] Tap opens correct store for Business app: Android (`ua.com.dospravy.business.app`), iOS (`https://apps.apple.com/ua/app/id6779532784`).
    - [ ] Device registration `POST /api/v1/notifications/uids/` accepts and persists `app_version` (updates version on existing device record without creating duplicates; visible in Django Admin).
    - [ ] Management command `send_app_update_push --android <ver>` / `--ios <ver>` targets only matching platform & users with notifications enabled.

---

## Superseded requirements and release tracking

### `#23522` — [Back-end] Промо-магазини: +10% до ставки на місяць... (`Pending`)

- **URL:** https://redmine.eco-n-tech.co.uk/issues/23522
- **Why skipped:** Explicitly superseded by `#23656`:
    - `#23522` Journal `#125979`: _«Поки не тестуємо так я з'явилася нова задача https://redmine.eco-n-tech.co.uk/issues/23656»_
    - `#23656` Journal `#126320`: _«#23523 і #23522 не актуальні»_

### `#23523` — [FE] Промо-магазини: керування промо, позначка «гаряча пропозиція», показ ставки +10% (`Reopened`)

- **URL:** https://redmine.eco-n-tech.co.uk/issues/23523
- **Old feature superseded.** Removal was requested. Verify obsolete controls are absent before closing cleanup:
    - `#23523` Journal `#126305`: _«Так як функціонал по промо зроблено в рамках задачі https://redmine.eco-n-tech.co.uk/issues/23656 зробили цей функціонал у іншому вигляді, все що не використовується прошу прибрати.»_
    - `#23656` Journal `#126320`: _«#23523 і #23522 не актуальні»_

### `#23574` — [BE+FE] Рекламування локації: до 50 промо-магазинів замість одного (`QA`)

- **URL:** https://redmine.eco-n-tech.co.uk/issues/23574
- **Old cap superseded.** FE removal reported. Confirm the old 50-location cap does not affect 51–100 and review residual BE cleanup:
    - `#23574` Journal `#126307`: _«Так як функціонал по промо зроблено в рамках задачі https://redmine.eco-n-tech.co.uk/issues/23656 ... все що не використовується прошу прибрати.»_
    - `#23574` Journal `#126312`: _«Фронт прибраний»_

### `#23689` — Release V4 (`Ready for Stage`)

- **URL:** https://redmine.eco-n-tech.co.uk/issues/23689
- **Release evidence required:** Deployment tracking ticket for deploying version 614 (`Release V4`) to Stage/Prod (Journal `#126469`: _«Прошу поставити на прод V4»_), not a testable feature itself.
