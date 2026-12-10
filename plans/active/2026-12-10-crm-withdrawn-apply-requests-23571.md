# CRM Withdrawn Apply Requests Coverage (`#23571`)

> **Source of Truth:** Redmine [#23571](https://redmine.eco-n-tech.co.uk/issues/23571) (related: [#23149](https://redmine.eco-n-tech.co.uk/issues/23149), [#23335](https://redmine.eco-n-tech.co.uk/issues/23335), [#23336](https://redmine.eco-n-tech.co.uk/issues/23336)) · BE `MR !678` (`development`) · FE `towork-crm-front` (`dev`).
> **Scope:** API contract/negative/security coverage + CRM Web UI Hybrid API+UI coverage on `dev` (not tagged `@prod` until merged to `stage`/`main`).
> **Evidence:** `evidence: N/A` (verified live on `dev`: 5/5 API + 2/2 CRM Web Playwright tests passed, `npm run verify` 8/8 gates & `npm run test:infra` 14/14 passed).

## Known Notes / Out-of-Scope Items

- Figma status icons on partial-withdraw shifts (green checkmark + orange clock) are intentionally not implemented in `#23571` pending PM confirmation (Journal `#125756`).
- Live `dev` discrepancy noted for PM/FE: yellow partial-withdraw box displays `withdrawn_at` date (today) instead of the withdrawn shift's `date_start` shown in Figma.
- Confirmed BE bug on `dev`: after confirming (`assign`) or refusing (`refuse`) remaining shifts in a partially withdrawn `apply_request`, `GET /v1/orders/apply-requests/?include_withdrawn=1` still returns a zombie `withdrawn` card and `POST .../dismiss/` returns `400 Card is not fully withdrawn.`.

## Execution Checklist

- [x] Create dedicated git branch `issues-23571` and active plan
- [x] Add strict Zod v4 schemas (`crmApplyRequestShiftSchema`, `crmApplyRequestGroupSchema`, `dismissApplyRequestResponseSchema`) in `shared/api/common/schemas/shift.schema.ts` and typed methods in `shared/api/common/shiftsApi.ts`
- [x] Author API Positive spec `tests/api/ds/shift-withdraw/crm-withdrawn-apply-requests.positive.api.spec.ts` (`[API-WITHDRAW-004..006]`)
- [x] Author API Negative / Security / BVA spec `tests/api/ds/shift-withdraw/crm-withdrawn-apply-requests.negative.api.spec.ts` (`[API-WITHDRAW-007..008]`)
- [x] Author CRM Web Page Object `tests/web/ds/crm/pages/WithdrawnApplyRequestsPage.ts` and Hybrid API+UI spec `tests/web/ds/crm/specs/withdrawn-apply-requests/withdrawn-apply-requests.positive.web.spec.ts` (`[CRM-WITHDRAW-001..002]`)
- [x] Update `tests/api/ds/shift-withdraw/README.md` and create `tests/web/ds/crm/specs/withdrawn-apply-requests/README.md`
- [x] Run live `dev` Playwright tests (7/7 passed: 5 API + 2 CRM Web), `npm run registry:sync`, `npm run wiki:sync`, `npm run repo:map`, `npm run verify` (8/8 gates green), `npm run test:infra` (14/14 passed)
- [ ] Follow-up after BE fix: assert partial-withdraw group disappears from `GET /v1/orders/apply-requests/?include_withdrawn=1` after confirming/refusing remaining shifts
