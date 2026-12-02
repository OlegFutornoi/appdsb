# APPDS — Test Registry

> Auto-generated from `tests/{mobile,web,api}`. Do not edit manually — run `npm run registry:sync`.

## Summary

- **Total tests:** 126
- **By domain:** DS API: 56 | Infra: 13 | DS CRM Web: 8 | DS: 5 | DSB API: 20 | DSB: 1 | DSB CRM Web: 10 | DS E2E: 13
- **By tag:** `@ds_api`: 56 | `@smoke`: 44 | `@regression`: 111 | `@positive`: 75 | `@mutating`: 74 | `@orders`: 50 | `@negative`: 51 | `@boundary`: 32 | `@security`: 32 | `@auth`: 20 | `@ds_crm_api`: 25 | `@prod_safe`: 52 | `@registration`: 13 | `@ds_crm`: 8 | `@ds`: 18 | `@launch`: 9 | `@dsb_crm_api`: 18 | `@profile`: 24 | `@dsb_api`: 2 | `@dsb`: 1 | `@dsb_crm`: 10 | `@e2e`: 13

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

