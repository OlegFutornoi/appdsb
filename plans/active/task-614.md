# #614 — Release V4 acceptance and coverage gaps

> **Source of Truth:** [Redmine version 614 · open issues](https://redmine.eco-n-tech.co.uk/projects/fora/issues?fixed_version_id=614&set_filter=1&status_id=o) · [Release #23689](https://redmine.eco-n-tech.co.uk/issues/23689)
>
> **Branch:** `task-614` | **Plan Mode:** `FULL` | **Plan Status:** `DRAFT` | **Production smoke:** 11 passed · 8/9 active tickets exercised · 2026-12-19
>
> [Smoke review and mobile gaps](#production-smoke-review) · [Production smoke by ticket](#production-smoke-by-ticket) · [Issue evidence and existing IDs](version-614-audit.md) · [Editable decision map](version-614.excalidraw). 614 is the version ID. Block 2 checked on staging. Other blocks retain the 18 Dec baseline. [Block 2 findings](#block-2-staging-check).

## 1. Requirements Checklist

- [x] R0 Reconcile all 13 issues, superseded requirements and 89 registered cases with actual discovery. D0 / inventory.
- [ ] R1 #23614 Reconcile six failures, deployed changes, filters, exact timestamps, role parity, decisions and cost. D1 / V4-001–003.
- [ ] R2 #23635 Reconcile five failures and prove DEMO isolation, shared profile, routing, seed/reset and end-to-end shift. D2 / V4-004–006.
- [ ] R3 #23580 Verify backfill, actor scope, transitions and flag persistence. D3 / V4-007.
- [ ] R4 #23348 Verify live responsive checklist, navigation and persistence. D3 / V4-008.
- [ ] R5 #23591 Resolve expected failure separately and reconcile live funnel with application decisions. D4 / V4-009–010.
- [ ] R6 #23575 Verify auto-assigned denial, auto-confirmed rating and HR persistence. D5 / V4-011–012.
- [ ] R7 #23656 Verify campaign rules, audience, reports, v2 and financial invariance. D6 / V4-013–017.
- [ ] R8 #23679 Verify approved CRM flow. #23522, #23523 and #23574 retain cleanup checks only. D6 / V4-018–020.
- [ ] R9 #23667 Verify device lifecycle, targeting and store routing. D7 / V4-021–022 and M1.
- [ ] R10 #23689 Attach exact build, evidence and disposition for every unresolved result. D0 / M2.

## 2. Dataset & Setup Architecture

- **Option A (chosen)** — Typed API fixtures and small live UI checks keep role and timing variants reproducible.
- **Option B (rejected)** — Shared mutable staging data makes it hard to distinguish seed drift from product defects.

### Dataset Discovery Analysis

One correlation token per case and pinned Kyiv-relative dates. Compare exact included and excluded IDs. An empty response needs a positive control. Staging regression only. See the production smoke section for the owner-approved scope. No production sends or shared tenant resets.

### Required Dataset Matrix

| ID  | Actors / entities                                                                                       | Included, decoy and boundary states                                                                                                       | Requirements | Creation / cleanup                                                             |
| --- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------ |
| D0  | Release owner, QA                                                                                       | Candidate BE/FE, migration, flags and mobile builds vs older dev notes                                                                    | R0, R10      | Read version manifest and retain report                                        |
| D1  | Admin, supervisor, HR, agent, foreign tenant                                                            | Active and archived orders, mixed pending and unworked, overdue, rejected, paused, ended working, closed month                            | R1           | Shift setup API, registry cleanup                                              |
| D2  | Disposable demo, Fora control, Django superuser and ordinary staff, shared and single-tenant contractor | Eligible invite, moderated store, shared profile, unique names vs collision, no event in control tenant                                   | R2           | Isolated seed fixture, restore snapshot and revoke sessions                    |
| D3  | Manager, direct and group deputy, foreign HR                                                            | Pre-existing complete, fresh 0–4, no reviews, auto/cancel, flag on/off                                                                    | R3–4         | Isolated HR fixtures, restore flag and users                                   |
| D4  | HR, agent, admin, system                                                                                | Pending and refused applications, null/text reason, permit-only decoy, other store, empty period, invalid day                             | R5           | API fixtures and registry                                                      |
| D5  | HR and contractor                                                                                       | Auto-assigned, auto-agreed unrated, duplicate, 1–4 vs 5                                                                                   | R6           | Lifecycle fixture and registry                                                 |
| D6  | Admin, agent, foreign tenant, contractor                                                                | 0/1/50/51/100/101 locations, 40/41 chars, overlap/adjacent, four states, mixed shift dates, confirmed vs unconfirmed, multiple currencies | R7–8         | API factories, delete future records, disposable snapshot for locked campaigns |
| D7  | Consenting test devices on both OSs                                                                     | Signed in/out, enabled/disabled, opposite OS, new/existing UID, offline foreground retry                                                  | R9           | Test-only delivery harness, remove UID and verify absence                      |

### Execution Sequence (3-Stage Pipeline)

1. **Stage A — Dataset & Factories.** Define typed case tables and isolated snapshots. Verify fixture support for past periods and async events.
2. **Stage B — API-Level Initial Setup.** Register each created ID with `CleanupRegistry`, assert identities, seed controls and verify readback before UI.
3. **Stage C — Test Execution, Dual Verification & Teardown.** Match API, UI and persisted data. Use bounded polling for asynchronous effects and a positive delivery sentinel before testing absence. Restore in `finally` and verify cleanup.

## 3. Implementation Plan

### Goals

Obtain one auditable candidate run, classify each failure and close the gaps in the [audit](version-614-audit.md). Require build-specific evidence or a documented owner decision for each exception.

### Non-Goals

- No product changes, production writes outside the approved smoke scope, bulk pushes, or revival of monthly +10% and the 50-store cap.
- No independent acceptance of version 609 or unversioned #23640.

### Verified Facts (Evidence Ledger)

| Evidence                                                                             | Status   | Implication                                                                                                       |
| ------------------------------------------------------------------------------------ | -------- | ----------------------------------------------------------------------------------------------------------------- |
| Redmine all/open queries, issue journals and [audit](version-614-audit.md)           | VERIFIED | Same 13 IDs, nine active feature scopes                                                                           |
| `docs/test-registry.json` and targeted Playwright discovery at b208a9b               | VERIFIED | 74 API + 12 CRM + 3 HR. No #23679 spec                                                                            |
| `npm run api:lookup -- promo-campaigns` and promo specs                              | VERIFIED | GET list supports limit/offset/status/search. Check runtime envelope against cached schema before extending tests |
| `config/qa-test-standards.json`, `config/qa-anti-patterns.json`                      | VERIFIED | Contract, isolation, boundary, non-empty and web-first checks                                                     |
| Candidate SHA, flag policy, real device access, safe clock/job fixtures and rollback | Open     | Confirm before dependent work. Record unavailable checks as blocked                                               |

### Architectural Trade-offs

- **Option A (chosen)** — Keep status, role and boundary variants in one catalog per feature so a new variant changes one row. Verify persisted results with a live control.
- **Option B (rejected)** — Mock-only suites scale cheaply but miss deployment, auth and flag faults.

### Implementation Tasks

- [x] T0 Read: `plans/active/version-614-audit.md` and reconcile source, registry, local records and discovery.
- [ ] T1 Stage A — Verify build and isolated rollback. Reuse existing builders. Define typed role, timing and filter tables for D1–D7.
    - Read: `shared/helpers/shiftControlSetup.ts`
    - Read: `shared/helpers/dsbDemoTenantDataset.ts`
    - Read: `shared/helpers/dsbTenantIsolationHelpers.ts`
    - Create: `shared/helpers/dsbCampaignDataset.ts`
- [ ] T2 Stage B — Seed via API and prove decoy visibility for its owner. Verify the flag both ways, device audience and readback. Stop affected cases if reset or rollback is unsafe.
    - Read: `shared/api/dsb/shiftControlApi.ts`
    - Read: `shared/api/dsb/schemas/promoCampaigns.schema.ts`
- [ ] T3 Stage C — First rerun the 12 failed IDs from the inventory, then cover remaining cases once per candidate with retries off. Use the paths below and the existing 20-file list, deduplicating IDs. Save actual HTTP response for DASH-029 separately. Capture traces, builds, flags and cleanup results.
- [ ] T4 Update feature READMEs and run `npm run registry:sync`, `npm run wiki:sync`, `npm run verify`, `npm run test:infra` after spec changes. Validate with `node .agents/skills/zero-trust-planning/scripts/verify-plan.mjs plans/active/task-614.md`.

### Review Focus

1. Wrong build or disabled flag masks behavior — D0/D3, T2.
2. Empty collections or mock-only success — D1/D4/D6, T2.
3. Cross-tenant leakage or missing positive event — D2/D7, T3.
4. Cutoff, retry and duplicate races — D5–D7, T3.
5. Locked data, expected failures or stale reports distort sign-off — D0/D6, T3–T4.

## 4. Test List

### Production smoke by ticket

**19 Dec 2026 · 11 distinct Playwright tests passed, 0 failed · 8 of 9 active tickets exercised.** Production deployment reported by owner. Exact build IDs unavailable. T1–T3, V4 regression rows and the diagram remain staging history. No full acceptance verdict.

- [x] A · D0 — Reconciled 13 tickets. Original 89 tests in 20 files included 5 with standalone `@prod`. Added 3 live web cases and adapted 4 existing cases for prod. Release inventory now 92 tests, 12 tagged for prod. DSB-PROMO-003 excluded from this functional run.
- [x] B · D1–D7 — Confirmed configured company ID, HR and test contractor point to active AQTEST. Initially zero orders. Owner authorized one open paid shift. No change to flags, no DEMO reset or update broadcast.
- [x] C — Targeted Playwright runs with TEST_ENV=prod, one worker, repeat-each 1 and retries 0. API 7, CRM 3, HR 1. HR-ONBOARD-004 rechecked after strengthening assertions, counted once. Manual readbacks below are additional evidence.
- [x] Local gates — npm run verify passed including 22 AST rules, registry, wiki and repo map. npm run test:infra passed 15/15. The orchestrator targets dev, so production used the repository Playwright config directly.

| Ticket      | Production evidence                                                                                                                                                                                                              | Remaining scope                                                                 |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| #23656 · D6 | DSB-PROMO-001/002/004 passed. List, scheduled AQTEST campaign, edit, deactivate/reactivate, zero-shift report, XLSX response, deletion 204 and three input validations. CRM list empty afterward.                                | Populated report and workbook values.                                           |
| #23679 · D6 | New DSBCRM-PROMO-001 passed. Admin opened Просування, checked columns, name, cashback preview, period and AQTEST selection 1/100. Launch enabled, no campaign write.                                                             | Actual UI launch, editing and reporting.                                        |
| #23580 · D3 | API-ONBOARD-001 passed. Live business flag false. All four HR steps changed from false to true after the single order, assignment, confirmation and rating.                                                                      | Backfill and deputy progress.                                                   |
| #23348 · D3 | New HR-ONBOARD-004 passed. With rollout off, no widget or onboarding requests at 1440×900 or 390×844.                                                                                                                            | Enabled UI and CTA remain blocked by the flag.                                  |
| #23614 · D1 | New DSBCRM-SHIFTCTRL-007 passed. Active and archive tab counts match API. After rating, list and detail both returned agreed, 3600 seconds, 1 UAH, rating 4. Expanded CRM row showed 1:00 год and 1.00 ₴ with confirmation icon. | Confirmation via CRM, breaks and rejection. This shift was confirmed by HR API. |
| #23591 · D4 | DSB-DASH-012 and DSBCRM-DASH-007 passed. Live GET/POST counts, pagination, store filter, admin and agent table with seven columns.                                                                                               | Rejection reason and funnel changes on a controlled rejection.                  |
| #23575 · D5 | DSB-SHIFT-003 passed. Unrated agreed shift → 4/5 with comment. HR GET retained score, comment and actor. Rated HR row showed an icon with tooltip «Оцінка», no inline number. Opening it showed the test comment.                | Confirm intended inline display and scheduled auto-confirmation.                |
| #23635 · D2 | BLOCKED. Official production DEMO admin configuration absent. AQTEST belongs to Fora and cannot stand in for DEMO.                                                                                                               | Verify DEMO profile, stores, orders and invite with dedicated access.           |
| #23667 · D7 | DSB-APPVER-001 passed. Synthetic iOS registration changed 2.5.0 → 2.6.0 on the same UID. Follow-up device list returned 200 and no entries.                                                                                      | Actual delivery and store routing on iOS and Android.                           |
| #23689 · D0 | Production smoke recorded. No failed automated checks in the selected set.                                                                                                                                                       | Attach deployed build IDs and disposition of remaining checks.                  |

**Deferred cleanup**

- [ ] AQTEST · DSB-SHIFT-003 · order `17d64a8e-05ab-4734-9326-bc28d1199276` · 19 Dec 16:06–17:06 Kyiv. Tracked in `logs/created-test-orders.json`. Left in place at owner request. The order returned `send_to_p2p: true` and 1 UAH due. Transfer status is unknown. Check payment state before cleanup. Delete only this run's verified order.

**Separate regression list**

- [ ] Campaign overlaps, date boundaries, invalid dashboard day, cancellation counters, duplicate ratings, backfill, scheduled jobs, DEMO reset, device retries and logout. Keep the staging observations below separate.
- [ ] Superseded #23522/#23523/#23574 — check removal of monthly bonus logic, old buttons and the 50-store cap during regression.

### Staging regression backlog

Proposed additions or strengthened cases, not included in the 89. Each row is one parameterized scenario group. All automation uses `@regression @mutating` plus the tags shown, the full ticket URL in the suite title and Stage C cleanup. Paths relative to the layer root. Keep current IDs when extending an existing check. V4 numbers are plan references.

| ID     | Layer / path                       | Tags                   | Dataset and expected result                                                                                                                                                                                       |
| ------ | ---------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V4-001 | API shift-control positive         | @dsb_api @positive     | D1 Single and combined filters return exact orders, timestamps equal across three responses                                                                                                                       |
| V4-002 | API shift-control negative         | @dsb_api @negative     | D1 Admin denied shift CRUD, supervisor retained, closed-month denial leaves data intact                                                                                                                           |
| V4-003 | CRM shift-control positive         | @dsb_crm @positive     | D1 Approve rejected/paused, reject ended working, compare cost and persisted state                                                                                                                                |
| V4-004 | API demo-tenant positive           | @dsb_api @positive     | D2 Login, order, invite through confirmation and dashboard. Owner profile remains tenant-specific                                                                                                                 |
| V4-005 | API demo-tenant-isolation negative | @dsb_api @negative     | D2 Real assign/refuse decoys denied, WS reaches owner only, no external job or mail effects                                                                                                                       |
| V4-006 | Django Admin via CRM runner        | @dsb_crm @positive     | D2 Superuser seed 1 tenant, 6 clients, 25 contractors and links, 30 orders, 1 campaign. Five credential pairs once, no log exposure. Staff 403, wrong key and concurrent reset blocked, verify rotation both ways |
| V4-007 | API onboarding positive            | @dsb_api @positive     | D3 Backfill, manager/deputy scope, colleague and compliance events, automatic and cancelled steps, independent seen flags                                                                                         |
| V4-008 | HR onboarding-checklist positive   | @dsb_hr @positive      | D3 Live CTA, throttle, collapse, login, no reviews, completion once, flag off suppresses calls                                                                                                                    |
| V4-009 | API pending-rejected negative      | @dsb_api @negative     | D4 Invalid date returns 400 with no leak. Record actual before removing expected failure                                                                                                                          |
| V4-010 | CRM pending-rejected positive      | @dsb_crm @positive     | D4 Period/store separately and together, exact funnel count, authors, reasons, empty state                                                                                                                        |
| V4-011 | API rate-agreed-shift negative     | @dsb_api @negative     | D5 Auto-assigned 400 and no write, auto-confirmed accepts rating                                                                                                                                                  |
| V4-012 | HR shift-rating positive           | @dsb_hr @positive      | D5 Enforce comment in UI only, saved number survives reload and duplicate                                                                                                                                         |
| V4-013 | API promo-campaigns positive       | @dsb_crm_api @positive | D6 Status/search alone and combined, pagination, all lifecycle transitions, counters and full PATCH replacement                                                                                                   |
| V4-014 | API promo-campaigns negative       | @dsb_crm_api @boundary | D6 POST/PATCH limits, same payload replay, overlap conflicts, forbidden edits and reactivation leave data unchanged                                                                                               |
| V4-015 | API promo-campaigns negative       | @dsb_crm_api @negative | D6 Agent reads only, foreign tenant denied, verify Django read-only separately                                                                                                                                    |
| V4-016 | API promo-campaigns positive       | @dsb_crm_api @positive | D6 Compare XLSX rows and totals by currency with shifts before/after location add and deactivation, unchanged rates/billing/dashboard/hot offers                                                                  |
| V4-017 | API promo-campaigns positive       | @dsb_api @positive     | D6 Feed, detail, invite and mixed shifts expose exact badge or null before start and at boundaries                                                                                                                |
| V4-018 | CRM promo-campaigns positive       | @dsb_crm @positive     | D6 List, filter, wizard, preview, edit, toggles, deletion, no legacy controls                                                                                                                                     |
| V4-019 | CRM promo-campaigns negative       | @dsb_crm @negative     | D6 Agent read-only, locked fields, validation, conflict location and campaign                                                                                                                                     |
| V4-020 | CRM promo-campaigns positive       | @dsb_crm @positive     | D6 Visible report and downloaded cells match persisted rows and totals                                                                                                                                            |
| V4-021 | API app-version positive           | @dsb_api @positive     | D7 Both platforms, one persisted device after retries and none after logout                                                                                                                                       |
| V4-022 | iOS app-update positive            | @dsb @positive         | D7 Launch/retry, target and string params, copy, APNs, background/cold/signed-out tap and fallback                                                                                                                |
| M1     | Android + delivery evidence        | Manual                 | D7 Mirror iOS on Android. Verify OS and opt-in isolation in controlled harness                                                                                                                                    |
| M2     | Release manifest                   | Manual                 | D0 Verify DEMO handover and six role logins without logging secrets. Verify backend first, migrations, three #23614 changes, rollout flags and accepted exceptions                                                |

Existing exact paths and case IDs are in the [inventory](version-614-audit.md#spec-inventory). New suites planned under these paths.

- Create: `tests/web/dsb/crm/specs/demo-admin/demo-admin.positive.web.spec.ts`
- Create: `tests/web/dsb/hr/specs/shift-rating/shift-rating.positive.web.spec.ts`
- Create: `tests/web/dsb/crm/specs/promo-campaigns/promo-campaigns.positive.web.spec.ts`
- Create: `tests/web/dsb/crm/specs/promo-campaigns/promo-campaigns.negative.web.spec.ts`
- Create: `tests/mobile/dsb/specs/app-update/app-update.positive.spec.ts`

## Findings & Discovered Weak Spots

See the [decision matrix](version-614-audit.md#decision-by-ticket). Keep HOLD until each applicable requirement has a clean candidate result or a recorded, scoped release exception. No implementation or environment changes in Stage 1.

### Production smoke review

**19 Dec 2026 · 11 unique cases reviewed.** No confirmed production defect in the exercised paths. The 11 passes document the original run. They do not certify the native apps or the complete release. The disabled HR flag, icon-only rating cell and unavailable DEMO access require rollout, design or access confirmation, respectively. The AQTEST payment flag still needs reconciliation before cleanup.

#### Open findings

- **blocker(isolation):** [Existing DSB-PROMO-004](../../tests/api/dsb/promo-campaigns/promo-campaigns.negative.api.spec.ts#L90) checks only HTTP 400 for three creates. If a regression accepts one, the test fails without tracking or removing the campaign. No such acceptance was observed. Before repeating on prod, register any unexpected creation using a unique marker and verified ownership, clean it up and assert the field-specific errors. AP-007.
- **issue(coverage):** [Existing DSB-PROMO-001](../../tests/api/dsb/promo-campaigns/promo-campaigns.positive.api.spec.ts#L40) passes with zero campaigns. Reproduced offline. It checks only the first result when populated. [Existing DSB-PROMO-002](../../tests/api/dsb/promo-campaigns/promo-campaigns.positive.api.spec.ts#L97) uses fixed 2029 dates, zero shifts and XLSX headers. Neither validates populated workbook rows. Use a dedicated seeded campaign, relative dates and compare report rows with the workbook.
- **issue(coverage):** [Existing DSB-DASH-012](../../tests/api/dsb/dashboard/pending-rejected.positive.api.spec.ts#L67) compares counts and lengths. Different rows of the same length pass. [Existing DSBCRM-DASH-007](../../tests/web/dsb/crm/specs/dashboard/pending-rejected.positive.web.spec.ts#L38) checks headings for both roles. Require one known application and verify its rejection, reason and counter delta. [Existing DSBCRM-SHIFTCTRL-007](../../tests/web/dsb/crm/specs/shift-control/shift-control.positive.web.spec.ts#L233) checks tab totals only. The paid-row check was a separate manual readback.
- **issue(ui):** [Existing DSBCRM-PROMO-001](../../tests/web/dsb/crm/pages/PromoCampaignsPage.ts#L36) counts two text matches anywhere, including hidden nodes. A missing visible preview can pass. Scope the assertion to the preview and require visibility. Launch deliberately excluded.

#### Mobile coverage

**iPhone follow-up · 19 Dec 2026, 16:14 Kyiv** · Separate from the 11 API/web passes.

- [x] Installed WebDriverAgent on the paired iPhone 12. Initial session failed before any test because iOS did not trust the certificate. After owner trust, XCUITest started and [DSB launch smoke](../../tests/mobile/dsb/specs/smoke/app-launch.spec.ts) passed 1/1. Installed name «ДоСправи DEV», bundle `ua.com.dospravy.business.app`, version 1.1.0 (51). The runner environment does not prove which backend this binary uses.
- [x] Additional device checks passed for [first onboarding slide](../../dumps/dsb-release614-2026-12-19T14-15-05-378Z.png), foreground after 3 seconds in background, termination and cold launch. First tap showed the [iOS notification prompt](../../dumps/dsb-release614-prompt.png), outside the application hierarchy.
- [x] Selected «Дозволити» with owner approval. The system prompt closed and the [guest login screen](../../dumps/dsb-release614-final.png) displayed the empty +380 phone field and disabled Next button. The initial guest check stopped before login.
- [ ] Confirm actual Business release build, update delivery, store redirect and campaign badge. Five CRM invitation cases are unrelated to these tickets and change pending invites.

**Contractor cabinet · DSB DEV 1.1.0 (51) · 19 Dec**

- [x] Signed in with contractor slot 1, selected Fora Head over DEMO Retail Group and opened the authenticated feed. Existing data was sufficient. No new orders or invitations were needed.
- [x] Added [DSB cabinet smoke](../../tests/mobile/dsb/specs/smoke/contractor-cabinet.positive.spec.ts) (DSB-SMOKE-002). Observed both task segments before restart. OTP auto-submit, company selection and the address hint required changes to the login flow.
- [x] 19:44 Kyiv · DSB-SMOKE-002 passed 1/1 in 16.2 s on the reconnected iPhone 12. The existing Fora Head session survived a cold launch. Both «Заплановані» and «Пропозиції вам» appeared before and after restart. The test returned to «Пошук» without another OTP.
- [ ] The earlier in-app cashback card did not reappear during the passing run. Guarded dismissal remains unverified with a visible card. This smoke does not establish the #23656 campaign badge contract or #23667 push delivery.
- [x] npm run verify and npm run test:infra passed (15/15). Registry, wiki and repo map synchronized.

**Original API/web run and release gaps**

- [#23667](https://redmine.eco-n-tech.co.uk/issues/23667) — release 614 backend and Business integration. [Existing DSB-APPVER-001](../../tests/api/dsb/app-version/app-version.positive.api.spec.ts#L47) sent two synthetic iOS registrations. No app launch, real push, version targeting, tap, App Store or Google Play redirect was exercised. Verify on consenting iOS and Android devices, including cold start. Check persistence and logout separately.
- [#23656](https://redmine.eco-n-tech.co.uk/issues/23656) — mobile API v2 promo fields in feed, order detail, invitations and per-shift data were untested. Compare the same campaign against eligible and ineligible shifts, then verify badge rendering in the Business app. Related mobile UI #23671 and push work #23382 belong to version 609 in the [release audit](version-614-audit.md#decision-by-ticket).
- [Existing API-ONBOARD-001](../../tests/api/dsb/onboarding/onboarding.positive.api.spec.ts#L41) checks the HR contract. [Existing HR-ONBOARD-004](../../tests/web/dsb/hr/specs/onboarding-checklist/onboarding-checklist.positive.web.spec.ts#L296) used two browser sizes with the flag off. [Existing DSB-SHIFT-003](../../tests/api/dsb/shift-lifecycle/rate-agreed-shift.positive.api.spec.ts#L21) used APIs including contractor actions. None used a native app. No matching registered native cases found among 43 DS/DSB tests. DEMO identity and invitation flows remain blocked separately.

#### Anti-Pattern Promotion

- [x] AP-016 — Both campaign writes could fall back to the first company. [Store lookup](../../shared/api/dsb/demoTenantApi.ts#L116) now requires the exact configured active AQTEST ID on prod. Dev and staging without an ID require a unique test store on the returned page.
- [x] AP-017 — Device and fallback campaign cleanup now check HTTP success. Updated the API author skill, registry and AST rules. The two checks caught four original violations. The guardrails detect positional fallbacks and discarded raw responses, not every possible cleanup failure.
- [x] npm run verify passed, 24 AST rules. npm run test:infra passed 15/15. Four local mocked API cases passed. A wrong company blocked both campaign writers and injected DELETE 500 responses failed both cleanup paths as expected. No production writes or native runs during review.

#### Zero-Trust Review Verdict: FAIL

- **Risk Level** HIGH_RISK · **Stage 1 (Spec Compliance)** FAIL for complete release coverage · **Stage 2 (Code Quality & Gates)** FAIL for outstanding test risks despite passing static gates.
- **Blockers** 1 · **Issues** 3 · **Suggestions/Nits** 0. Hold repeat production boundary writes until cleanup is covered.

### Block 2 staging check

**19 Dec 2026 · staging · APPDS b208a9b · partial acceptance.** All three Redmine journals were unchanged at recheck. [Sanitized Playwright results by ID](version-614-block-2.json). The 14:45 Kyiv run took 233 s, one worker, one attempt, no retries, cleanup enabled. Direct Playwright execution was used because the Antigravity workflow runner was unavailable. No new permanent specs were added. Supplemental checks below were separate live probes, excluded from runner totals.

| Ticket                                                  | Actual results                             | Verdict                                                                              |
| ------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------ |
| [#23580](https://redmine.eco-n-tech.co.uk/issues/23580) | 5 API passed                               | Core lifecycle and direct deputy scope confirmed. Historical migration unverified.   |
| [#23591](https://redmine.eco-n-tech.co.uk/issues/23591) | 7 API and 6 CRM passed, 1 expected failure | Functional path confirmed. Invalid calendar date defect reproduced.                  |
| [#23575](https://redmine.eco-n-tech.co.uk/issues/23575) | 6 API passed                               | Saving works on manually agreed shifts. Numeric display differs from journal 125659. |

**25 of 28 selected cases executed.** 24 ordinary passes, 1 expected failure, no unexpected failures or retries. The injection cases API-ONBOARD-003, DSB-DASH-018 and DSB-SHIFT-009 were excluded before discovery. Three CRM checks (009, 011, 015) use mocks. No deployment SHA was available. Do not add these counts to the 18 Dec baseline.

#### #23580 · V4-007

- [x] Live supervisor lifecycle from zero through completion. With a direct deputy's new order, manager pick availability changed false → true. Reporting enabled manager confirmation. Agreement disabled it. Deputy rating changed manager rate_workers.done false → true. Deputy celebration left manager celebration_seen false. A fresh supervisor started false while the manager was already started.
- [x] A seeded auto_assigned state counted toward pick_workers.done. After real assignment and cancellation, done stayed true and available became false. This checks the state handling, not the scheduled job.
- [x] Reproduced [125844](https://redmine.eco-n-tech.co.uk/issues/23580#note-6) at zero steps. The API accepts premature celebration. Previously classified minor. Flag remained false. No change to rollout settings.
- [ ] Verify backfill on an account with recorded pre-migration state, a separate company control and the actual scheduling job. No migration snapshot or scheduler evidence in this run.

#### #23591 · V4-009 and V4-010

- [x] [DASH-029](../../tests/api/dsb/dashboard/pending-rejected.negative.api.spec.ts#L151) reached the HTTP assertion. POST `/v1/tenants/dashboard/pending/` with `date_from=2026-02-30` and `date_to=2026-03-05` returned **500**, expected **400**. The expected-failure annotation explains the green runner summary. [125668](https://redmine.eco-n-tech.co.uk/issues/23591#note-6) classifies this as minor.
- [x] Two overlapping applications from the same test contractor. List / waiting / funnel leak changed 0/0/0 → 1/1/1 → 2/2/2 → 1/0/1 after assigning the second. The first became refused_auto, with Система, автоматично and «Перетин з призначеною зміною». Live CRM matched the API actor and reason.
- [x] Separate cancellation control returned HTTP 200 with status cancelled. The row disappeared, while apply_not_confirmed stayed 1. [Shared status schema](../../shared/api/common/schemas/shift.schema.ts#L3) omits cancelled. Treat this as a test contract discrepancy. Clarify whether cancellation should count as funnel loss before calling it a product defect.
- [ ] Retest invalid date after fix. Verify null reason on a real refused row, permit-only exclusion and complete UI filter combinations with a second store.

#### #23575 · V4-011 and V4-012

- [x] Seeded auto_assigned and verified before and after. Rating returned 400 without mentioning agreed. Status stayed auto_assigned and rating stayed null.
- [x] On a new manually agreed shift, open Оцінені and click the star. Saving was disabled without a comment for 1–4, enabled for 5. A 4 with comment saved with HTTP 200. Detail and refreshed list retained 4 and agreed. A duplicate returned 400 without overwriting the score.
- [x] Reproduced a display discrepancy after reloading the reviewed tab. The matching record returned control_rating=4 but the [rendered rating cell](version-614-rating-cell.png) showed only a gold star. [125659](https://redmine.eco-n-tech.co.uk/issues/23575#note-4) describes a number. Core save behavior meets the ticket description.
- [ ] Confirm the intended display and repeat on a shift auto-confirmed by the actual next-day job. Manually assigning an agreed status would not establish auto-confirmation.

Supplemental fixtures used dedicated orders and a test supervisor with cleanup in finally. No cleanup warnings were recorded. No production changes.

### Staging onboarding flag · 19 Dec 2026

- [x] Enabled `ONBOARDING_CHECKLIST_BUSINESS_ENABLED` in staging Django Admin under Constance. Verified it stayed checked after reload and authenticated `GET /v1/users/portal-features/` returned `onboarding_checklist.business: true`.
- [x] Reran `HR-ONBOARD-001` once with zero retries. It passed in 9.3 s, covering API-backed progress, collapse and expand, available action navigation, and the desktop and mobile layouts.
- [ ] R4 still tracks the remaining live scenarios listed in V4-008.

### #23614 staging retest · 19 Dec

- [x] Ran 21 existing checks at 15:06 Kyiv with one worker, one attempt and cleanup enabled. **16 passed, 5 failed.** API 12/15 and CRM 4/6. Three security probes (012, 015, 016) were excluded. [Results by ID](version-614-shift-control.json)
- [x] The live CRM checks reached successful confirmation (HTTP 200) and the updated indicators. Both 003 and 006 then failed because the amount cell showed `– ₴`. The drawer rejection in CRM 006 was downstream of the failing assertion. API approvals and rejection passed.
- [x] A separate two-hour `miss_work` fixture confirmed with HTTP 200, stored `agreed` and returned paid_time=7200. Both list and detail returned shift_cost=0 and to_pay=0. The selected category used a zero hourly rate at the time. See the store-rate follow-up below.
- [x] The previous list 500 and shift-detail 404 did not recur in the exercised paths. Normal, active, archive and not-worked list requests returned 200. API 003 and the list/detail and confirmation checks passed. API 002 stopped at test contractor OTP before running the seeded archive assertions.
- [x] API 001 used one HR location as the tenant allowlist and flagged another location. In a separate read, all eight returned orders matched the tenant's five-location catalog. No foreign order observed in that sample.
- [x] API 014 stopped at an empty price_currency in a legacy snapshot. Using a valid November snapshot, a test shift in the closed month returned 400 and remained miss_work.
- [ ] Verify the remaining seeded archive assertions, full role and timestamp coverage, and the deployed backend revisions from Redmine journal 126310.

#### #23614 · Reproduce the missing amount with API requests

Use `https://stage-business.dospravy.com.ua/api` as `{{base_url}}`. Use the same staging Tenant Admin session in each request. Select a dedicated test order in an open billing month with a past two-hour shift in `miss_work`. The [test fixture](../../shared/helpers/shiftControlSetup.ts#L62) creates this state. If checking the amount against a rate, record the rate on the order before confirming.

1. Find the test order and save the matching `contractor_shifts[].id` as `{{contractor_shift_id}}`. Use the contractor shift UUID for the remaining requests.

    ```http
    GET {{base_url}}/v1/users/agent/orders/?tab=all_active&not_worked=true&limit=100
    Authorization: Bearer {{tenant_admin_token}}
    ```

2. Read the current shift and verify `status=miss_work`. Record the planned start and end of the test shift as ISO 8601 values. Use a two-hour interval within the same test shift.

    ```http
    GET {{base_url}}/v1/users/agent/orders/contractor-shift/{{contractor_shift_id}}/
    Authorization: Bearer {{tenant_admin_token}}
    ```

3. Confirm the actual time. The two-hour reproduction omits `break_time`.

    ```http
    POST {{base_url}}/v1/users/agent/orders/contractor-shift/{{contractor_shift_id}}/status/
    Authorization: Bearer {{tenant_admin_token}}
    Content-Type: application/json

    {
      "status": "agreed",
      "date_start": "{{planned_start_iso}}",
      "date_end": "{{planned_end_iso}}"
    }
    ```

4. After HTTP 200, repeat the detail request and fetch the matching order with the `not_worked` filter cleared.

    ```http
    GET {{base_url}}/v1/users/agent/orders/?tab=all_active&limit=100
    Authorization: Bearer {{tenant_admin_token}}
    ```

    Staging returned the following fields in both the detail and the matching list row. The CRM row showed `– ₴`.

    ```json
    {
        "status": "agreed",
        "paid_time": "7200.0",
        "shift_cost": 0,
        "to_pay": 0
    }
    ```

For the 1 h 45 min variant, use a fresh test shift. Keep the two-hour interval and add `"break_time": "00:15:00"` to the confirmation body. Compare paid time against 6300 seconds and inspect the amount after clearing the filter. The CRM test reached confirmation and displayed `– ₴` for this variant. Its later persisted-time assertion was not reached.

#### #23614 · AQATEST rate follow-up

- [x] The fixture uses the first matching active category's store-specific rate on the order and shift. AQATEST originally had three zero category rates. The chosen category, «Пекар з приготування піци», was 0 UAH/hour and Fora Head allowed zero rates. This accounts for the 0 UAH from the original two-hour test.
- [x] An unchanged AQATEST rate of 1 UAH/hour for «Двірник» provided a paid control. The two-hour API confirmation returned 200, `agreed`, and `to_pay: 2`. CRM test DSBCRM-SHIFTCTRL-003 passed separately with this category.
- [x] Rechecked the staging catalog on 19 Dec at 15:21 Kyiv. All five active category rates were positive. The pizza baker and janitor rates were 100 UAH/hour, cashier 130, picker 150, and loader 10. The general location rate remained 0 and the tenant still allowed zero rates. The fixture uses the category-specific rate.

- [x] With the new 100 UAH/hour pizza baker rate, the same two-hour API fixture returned 200 UAH in both list and detail, and CRM test 003 passed. CRM test 006 passed the confirmation, amount, break duration and rejection assertions, then failed the runtime guard on three HTTP 500 console errors.

- [x] CRM 006 passed on the traced rerun in 32.1 s, including the 15-minute break and rejection. The trace contained no HTTP 5xx. The earlier transient errors were not reproduced. No test-runner retries were used in either run.
