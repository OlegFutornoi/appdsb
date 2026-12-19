# Redmine Version 614 (Release V4) — Full Issue Audit & Test Inventory

> **Source of Truth:** [Redmine Version 614 (Open Issues)](https://redmine.eco-n-tech.co.uk/projects/fora/issues?fixed_version_id=614&set_filter=1&status_id=o)
> **Audit Date:** 2026-12-18 (read full descriptions, all comments/journals, and related issues for all 13 tickets)

## Summary Matrix

| Category                                       | Issues                                                                                                             | Count  |       Automated Tests       |
| :--------------------------------------------- | :----------------------------------------------------------------------------------------------------------------- | :----: | :-------------------------: |
| **1. Covered (Active & Ready for Regression)** | `#23635`, `#23614`, `#23591`, `#23580` + `#23348`, `#23575`                                                        |   6    |   **84 tests / 17 specs**   |
| **2. Uncovered / Partially Covered (Active)**  | `#23656` (API smoke done), `#23679` (FE Web pending), `#23667` (`app_version` API smoke done; mobile push pending) |   3    | **5 smoke tests / 3 specs** |
| **3. Obsolete / Superseded (Do NOT Test)**     | `#23522`, `#23523`, `#23574`                                                                                       |   3    |              —              |
| **4. Meta / Release Tracking**                 | `#23689`                                                                                                           |   1    |              —              |
| **Total**                                      |                                                                                                                    | **13** |   **84 tests / 17 specs**   |

---

## 1. Covered Tasks (Ready to Run)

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
- **Automated Tests (15 tests / 4 files — `staging`: 15/15 PASS):**
    - [x] `tests/api/dsb/dashboard/pending-rejected.positive.api.spec.ts` (5): `DSB-DASH-012`..`015`, `028` (5/5 PASS on `staging`)
    - [x] `tests/api/dsb/dashboard/pending-rejected.negative.api.spec.ts` (4): `DSB-DASH-016`..`018`, `029` (4/4 PASS on `staging`)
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

## 2. Uncovered Active Tasks (Need Automated Tests)

### `#23656` — [BE] Промоушен магазинів Part 2: розділ «Реклама / Просування» і рекламні кампанії для локацій

- **URL:** https://redmine.eco-n-tech.co.uk/issues/23656
- **Status:** `QA` | **Notes:** **Replaces** `#23522`, `#23523`, `#23574`! MR `!169` (Journal `#126089`). Related FE `#23679` & Mobile `#23671`.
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
- **Status:** `Ready for Stage` | **Notes:** Originally `[Mobile Business]`, renamed to `[BE]` in Journal `#126070`. Relates to `#23382` (BE push sending command). **Note:** mostly mobile push/store redirect + `app_version` registration in `POST /api/v1/notifications/uids/`.
- **Smoke Tests Added (branch `task-v4-smoke`, 1/1 PASS on `staging`):**
    - [x] `tests/api/dsb/app-version/app-version.positive.api.spec.ts` (`DSB-APPVER-001`, `@prod`, `@smoke`)
- **Requirements Checklist (API + Mobile):**
    - [ ] Push payload handling (`data.target = "app_update"`, `data.params` JSON string containing `store_url` — parsed safely).
    - [ ] Correct push copy: title «Вийшло оновлення ДоСправи», body «Оновіть застосунок, щоб усе працювало швидко і без збоїв. Це займе хвилину.».
    - [ ] Tap opens correct store for Business app: Android (`ua.com.dospravy.business.app`), iOS (`https://apps.apple.com/ua/app/id6779532784`).
    - [ ] Device registration `POST /api/v1/notifications/uids/` accepts and persists `app_version` (updates version on existing device record without creating duplicates; visible in Django Admin).
    - [ ] Management command `send_app_update_push --android <ver>` / `--ios <ver>` targets only matching platform & users with notifications enabled.

---

## 3. Obsolete / Superseded / Meta Issues (Do NOT Test)

### `#23522` — [Back-end] Промо-магазини: +10% до ставки на місяць... (`Pending`)

- **URL:** https://redmine.eco-n-tech.co.uk/issues/23522
- **Why skipped:** Explicitly superseded by `#23656`:
    - `#23522` Journal `#125979`: _«Поки не тестуємо так я з'явилася нова задача https://redmine.eco-n-tech.co.uk/issues/23656»_
    - `#23656` Journal `#126320`: _«#23523 і #23522 не актуальні»_

### `#23523` — [FE] Промо-магазини: керування промо, позначка «гаряча пропозиція», показ ставки +10% (`Reopened`)

- **URL:** https://redmine.eco-n-tech.co.uk/issues/23523
- **Why skipped:** Explicitly superseded by `#23656` (reopened only to remove unused code):
    - `#23523` Journal `#126305`: _«Так як функціонал по промо зроблено в рамках задачі https://redmine.eco-n-tech.co.uk/issues/23656 зробили цей функціонал у іншому вигляді, все що не використовується прошу прибрати.»_
    - `#23656` Journal `#126320`: _«#23523 і #23522 не актуальні»_

### `#23574` — [BE+FE] Рекламування локації: до 50 промо-магазинів замість одного (`QA`)

- **URL:** https://redmine.eco-n-tech.co.uk/issues/23574
- **Why skipped:** Explicitly superseded by `#23656`; unused FE already removed:
    - `#23574` Journal `#126307`: _«Так як функціонал по промо зроблено в рамках задачі https://redmine.eco-n-tech.co.uk/issues/23656 ... все що не використовується прошу прибрати.»_
    - `#23574` Journal `#126312`: _«Фронт прибраний»_

### `#23689` — Release V4 (`Ready for Stage`)

- **URL:** https://redmine.eco-n-tech.co.uk/issues/23689
- **Why skipped:** Meta/deployment tracking ticket for deploying version 614 (`Release V4`) to Stage/Prod (Journal `#126469`: _«Прошу поставити на прод V4»_), not a testable feature itself.

---

## 4. Staging Execution Summary (2026-12-18)

| Task                | Scope                                      |     Result     | Key Findings                                                                                                                                           |
| :------------------ | :----------------------------------------- | :------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `#23656`            | Promo Campaigns API smoke                  |  **4/4 PASS**  | All CRUD, report, export, RBAC, and BVA smoke checks pass                                                                                              |
| `#23667`            | `app_version` API smoke                    |  **1/1 PASS**  | Device register/update/delete works cleanly                                                                                                            |
| `#23575`            | Rate `agreed` shift API                    |  **7/7 PASS**  | Clean pass with `--cleanup`                                                                                                                            |
| `#23591`            | Dashboard pending/rejected (API + Web CRM) | **15/15 PASS** | API 9/9 + Web CRM 6/6 pass                                                                                                                             |
| `#23580` + `#23348` | Onboarding checklist (API + Web HR)        |  **8/9 PASS**  | API 6/6; `HR-ONBOARD-001` FAIL (`onboarding_checklist.business=false` on `staging`)                                                                    |
| `#23635`            | DEMO tenant & isolation                    | **24/29 PASS** | 1 Fail-By-Design (`DSB-ISO-011`); `DSB-DEMO-001/002/005/011` FAIL (active tenant / seed data mismatch on `staging`)                                    |
| `#23614`            | Shift Control (API + Web CRM)              | **18/24 PASS** | API 14/18 (`500` on `GET /v1/users/agent/orders/`, foreign client check, `404` shift detail, billing snapshot schema); Web 4/6 (`"– ₴"` after confirm) |
| **Total**           |                                            | **77/89 PASS** | **12 FAIL** (documented above; `#23679` FE Web & `#23667` mobile push still need tests)                                                                |
