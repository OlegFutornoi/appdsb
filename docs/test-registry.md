# APPDS — Test Registry

> Auto-generated from `tests/{mobile,web,api}`. Do not edit manually — run `npm run registry:sync`.

## Summary

- **Total tests:** 96
- **By domain:** DS API: 43 | Infra: 7 | DS: 5 | DSB API: 20 | DSB: 1 | CRM Web: 10 | DS E2E: 10
- **By tag:** `@ds_api`: 45 | `@smoke`: 30 | `@regression`: 87 | `@positive`: 55 | `@mutating`: 60 | `@orders`: 30 | `@negative`: 41 | `@boundary`: 26 | `@security`: 25 | `@auth`: 16 | `@ds_crm_api`: 17 | `@prod_safe`: 36 | `@registration`: 13 | `@ds`: 15 | `@launch`: 6 | `@dsb_crm_api`: 18 | `@profile`: 24 | `@dsb_api`: 2 | `@dsb`: 1 | `@dsb_crm`: 10 | `@e2e`: 10

## DS (5)

| ID | Feature | Test Case | Tags | Severity | Spec |
| --- | --- | --- | --- | --- | --- |
| `DS-AUTH-001` | `auth` | should log in with phone + OTP, match backend profile, and preserve session across background/relaunch | `@ds` `@smoke` `@regression` `@positive` `@prod_safe` `@auth` | blocker | [`tests/mobile/ds/specs/auth/phone-otp-login.positive.spec.ts:48`](../tests/mobile/ds/specs/auth/phone-otp-login.positive.spec.ts#L48) |
| `DS-AUTH-002` | `auth` | should block progression to OTP when phone number is incomplete (8 digits) | `@ds` `@regression` `@negative` `@boundary` `@prod_safe` `@auth` | normal | [`tests/mobile/ds/specs/auth/phone-otp-login.negative.spec.ts:37`](../tests/mobile/ds/specs/auth/phone-otp-login.negative.spec.ts#L37) |
| `DS-REG-001` | `registration` | should register Contractor 2 via mobile UI with generated data, verify in CRM, and clean up | `@ds` `@smoke` `@regression` `@positive` `@mutating` `@registration` | blocker | [`tests/mobile/ds/specs/registration/contractor-registration.positive.spec.ts:61`](../tests/mobile/ds/specs/registration/contractor-registration.positive.spec.ts#L61) |
| `DS-REG-002` | `registration` | should show all required field errors on empty submit and prevent registration bypass on relaunch | `@ds` `@regression` `@negative` `@security` `@mutating` `@registration` | critical | [`tests/mobile/ds/specs/registration/contractor-registration.negative.spec.ts:59`](../tests/mobile/ds/specs/registration/contractor-registration.negative.spec.ts#L59) |
| `DS-SMOKE-001` | `smoke` | should launch the TestFlight app and render UI hierarchy | `@ds` `@smoke` `@positive` `@prod_safe` `@launch` | blocker | [`tests/mobile/ds/specs/smoke/app-launch.spec.ts:7`](../tests/mobile/ds/specs/smoke/app-launch.spec.ts#L7) |

## DSB (1)

| ID | Feature | Test Case | Tags | Severity | Spec |
| --- | --- | --- | --- | --- | --- |
| `DSB-SMOKE-001` | `smoke` | should launch the TestFlight app and render UI hierarchy | `@dsb` `@smoke` `@positive` `@prod_safe` `@launch` | blocker | [`tests/mobile/dsb/specs/smoke/app-launch.spec.ts:7`](../tests/mobile/dsb/specs/smoke/app-launch.spec.ts#L7) |

## CRM Web (10)

| ID | Feature | Test Case | Tags | Severity | Spec |
| --- | --- | --- | --- | --- | --- |
| `DSBCRM-BILLING-001` | `billing` | Tenant Admin /billing page displays current period, backend payment profile, and snapshot cards with VAT total & status | `@dsb_crm` `@smoke` `@regression` `@positive` `@prod_safe` `@profile` | normal | [`tests/web/crm/specs/billing/billing.positive.web.spec.ts:20`](../tests/web/crm/specs/billing/billing.positive.web.spec.ts#L20) |
| `DSBCRM-BILLING-002` | `billing` | Date range inputs and search filter snapshot cards on /billing | `@dsb_crm` `@smoke` `@regression` `@positive` `@prod_safe` `@profile` | normal | [`tests/web/crm/specs/billing/billing.positive.web.spec.ts:44`](../tests/web/crm/specs/billing/billing.positive.web.spec.ts#L44) |
| `DSBCRM-BILLING-003` | `billing` | Clicking Рахунок and Звіт downloads valid Invoice and Report PDFs | `@dsb_crm` `@smoke` `@regression` `@positive` `@prod_safe` `@profile` | normal | [`tests/web/crm/specs/billing/billing.positive.web.spec.ts:72`](../tests/web/crm/specs/billing/billing.positive.web.spec.ts#L72) |
| `DSBCRM-BILLING-004` | `billing` | Non-admin CRM Agent cannot view /billing dashboard or billing API data | `@dsb_crm` `@regression` `@negative` `@security` `@prod_safe` `@auth` | normal | [`tests/web/crm/specs/billing/billing.negative.web.spec.ts:18`](../tests/web/crm/specs/billing/billing.negative.web.spec.ts#L18) |
| `DSBCRM-DASH-001` | `dashboard` | Fast FE smoke: both Зміни and Персонал tabs load with zero runtime errors, 4 losses segments without Відпрацьовано, no dropdown, and all 4 export buttons | `@dsb_crm` `@regression` `@positive` `@prod_safe` `@profile` `@smoke` | normal | [`tests/web/crm/specs/dashboard/dashboard.positive.web.spec.ts:19`](../tests/web/crm/specs/dashboard/dashboard.positive.web.spec.ts#L19) |
| `DSBCRM-DASH-002` | `dashboard` | Fast FE smoke: switching period preset reloads dashboard API cleanly without console or network errors | `@dsb_crm` `@regression` `@positive` `@prod_safe` `@profile` `@smoke` | normal | [`tests/web/crm/specs/dashboard/dashboard.positive.web.spec.ts:49`](../tests/web/crm/specs/dashboard/dashboard.positive.web.spec.ts#L49) |
| `DSBCRM-DASH-003` | `dashboard` | UI ranking across all 3 blocks (Магазини, Встановлення по магазинах, Встановлення по посадах) matches live API descending order | `@dsb_crm` `@regression` `@positive` `@prod_safe` `@profile` | normal | [`tests/web/crm/specs/dashboard/dashboard.positive.web.spec.ts:71`](../tests/web/crm/specs/dashboard/dashboard.positive.web.spec.ts#L71) |
| `DSBCRM-DASH-004` | `dashboard` | All 4 Вивантажити buttons download valid non-empty XLSX files with expected headers and text phones | `@dsb_crm` `@regression` `@positive` `@prod_safe` `@profile` | normal | [`tests/web/crm/specs/dashboard/dashboard.positive.web.spec.ts:125`](../tests/web/crm/specs/dashboard/dashboard.positive.web.spec.ts#L125) |
| `DSBCRM-DASH-005` | `dashboard` | Staff table scrolls horizontally without breaking page layout across 1440px, 1024px, and 768px viewports | `@dsb_crm` `@regression` `@positive` `@prod_safe` `@profile` `@smoke` | normal | [`tests/web/crm/specs/dashboard/dashboard.positive.web.spec.ts:215`](../tests/web/crm/specs/dashboard/dashboard.positive.web.spec.ts#L215) |
| `DSBCRM-DASH-006` | `dashboard` | Unauthenticated visitor is redirected to /login and cannot load tenant dashboard data | `@dsb_crm` `@regression` `@negative` `@security` `@prod_safe` `@profile` | normal | [`tests/web/crm/specs/dashboard/dashboard.negative.web.spec.ts:18`](../tests/web/crm/specs/dashboard/dashboard.negative.web.spec.ts#L18) |

