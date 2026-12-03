# DS CRM Logic V22 API Tests (`#23352`, `#23538`)

> **Source of Truth:** Redmine [#23352](https://redmine.eco-n-tech.co.uk/issues/23352) & [#23538](https://redmine.eco-n-tech.co.uk/issues/23538) (Release V22). All created test orders are hard-deleted in `finally` via `CleanupRegistry`.

## Run Commands

| Scenario / Suite                                    | Command                                                                                        |
| :-------------------------------------------------- | :--------------------------------------------------------------------------------------------- |
| All CRM Logic V22 tests on PROD (auto hard-delete)  | `npm run run:tests -- api --env=prod --spec=tests/api/ds/crm-logic-v22`                        |
| Read-only migration check only (`API-CRMLOGIC-001`) | `npm run run:tests -- api --env=prod --tag=@prod,@prod_safe --spec=tests/api/ds/crm-logic-v22` |
| All CRM Logic V22 tests on Staging (with cleanup)   | `npm run run:tests -- api --env=staging --cleanup --spec=tests/api/ds/crm-logic-v22`           |

## Coverage Summary

- **`crm-logic-v22.positive.api.spec.ts`**:
    - `[API-CRMLOGIC-001]` (`@prod_safe @smoke`) Verifies `status=cancelled` succeeds and legacy `status=deactivated` returns `0` orders after migration.
    - `[API-CRMLOGIC-002]` (`@mutating`) Verifies empty and occupied (`confirm: true`) order cancellation transitions to `cancelled` and double-cancel does not return `5xx`.
    - `[API-CRMLOGIC-003]` (`@mutating`) Verifies HR can approve a reported 4h shift with `new_time="06:00:00"` (+50% tolerance).
    - `[API-CRMLOGIC-004]` (`@mutating`) Verifies contractor can start an assigned shift 115 minutes after planned start (within the new 2-hour late-start window).
- **`crm-logic-v22.negative.api.spec.ts`**:
    - `[API-CRMLOGIC-005]` (`@mutating @boundary`) Rejects `new_time="07:00:00"` (+75%) on a 4h shift with `400` citing `50%` (not legacy `20%`), and verifies CRM `DELETE /v1/orders/external/{id}/shifts/{shift_id}/` succeeds on an occupied shift.
