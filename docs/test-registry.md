# APPDS — Test Registry

> Auto-generated from `tests/{mobile,web,api}`. Do not edit manually — run `npm run registry:sync`.

## Summary

- **Total tests:** 23
- **By domain:** API: 17 | DS: 5 | DSB: 1
- **By tag:** `@ds_crm_api`: 17 | `@smoke`: 6 | `@regression`: 21 | `@positive`: 7 | `@prod_safe`: 7 | `@auth`: 8 | `@negative`: 16 | `@boundary`: 10 | `@mutating`: 16 | `@registration`: 13 | `@ds_api`: 12 | `@security`: 7 | `@ds`: 5 | `@launch`: 2 | `@dsb`: 1

## DS (5)

| ID | Feature | Test Case | Tags | Severity | Spec |
| --- | --- | --- | --- | --- | --- |
| `DS-AUTH-001` | `auth` | should log in with phone + OTP, match backend profile, and preserve session across background/relaunch | `@ds` `@smoke` `@regression` `@positive` `@prod_safe` `@auth` | blocker | [`tests/mobile/ds/specs/auth/phone-otp-login.positive.spec.ts:33`](../tests/mobile/ds/specs/auth/phone-otp-login.positive.spec.ts#L33) |
| `DS-AUTH-002` | `auth` | should block progression to OTP when phone number is incomplete (8 digits) | `@ds` `@regression` `@negative` `@boundary` `@prod_safe` `@auth` | normal | [`tests/mobile/ds/specs/auth/phone-otp-login.negative.spec.ts:30`](../tests/mobile/ds/specs/auth/phone-otp-login.negative.spec.ts#L30) |
| `DS-REG-001` | `registration` | should register Contractor 2 via mobile UI with generated data, verify in CRM, and clean up | `@ds` `@smoke` `@regression` `@positive` `@mutating` `@registration` | blocker | [`tests/mobile/ds/specs/registration/contractor-registration.positive.spec.ts:44`](../tests/mobile/ds/specs/registration/contractor-registration.positive.spec.ts#L44) |
| `DS-REG-002` | `registration` | should show all required field errors on empty submit and prevent registration bypass on relaunch | `@ds` `@regression` `@negative` `@security` `@mutating` `@registration` | critical | [`tests/mobile/ds/specs/registration/contractor-registration.negative.spec.ts:42`](../tests/mobile/ds/specs/registration/contractor-registration.negative.spec.ts#L42) |
| `DS-SMOKE-001` | `smoke` | should launch the TestFlight app and render UI hierarchy | `@ds` `@smoke` `@positive` `@prod_safe` `@launch` | blocker | [`tests/mobile/ds/specs/smoke/app-launch.spec.ts:6`](../tests/mobile/ds/specs/smoke/app-launch.spec.ts#L6) |

## DSB (1)

| ID | Feature | Test Case | Tags | Severity | Spec |
| --- | --- | --- | --- | --- | --- |
| `DSB-SMOKE-001` | `smoke` | should launch the TestFlight app and render UI hierarchy | `@dsb` `@smoke` `@positive` `@prod_safe` `@launch` | blocker | [`tests/mobile/dsb/specs/smoke/app-launch.spec.ts:6`](../tests/mobile/dsb/specs/smoke/app-launch.spec.ts#L6) |

## API (17)

| ID | Feature | Test Case | Tags | Severity | Spec |
| --- | --- | --- | --- | --- | --- |
| `API-AUTH-001` | `auth` | CRM Agent can authenticate and fetch orders matching Zod contract | `@ds_crm_api` `@smoke` `@regression` `@positive` `@prod_safe` `@auth` | normal | [`tests/api/auth/crm-auth.positive.api.spec.ts:17`](../tests/api/auth/crm-auth.positive.api.spec.ts#L17) |
| `API-AUTH-002` | `auth` | Rejects invalid CRM credentials with 400/401 | `@ds_crm_api` `@regression` `@negative` `@prod_safe` `@auth` `@smoke` | normal | [`tests/api/auth/crm-auth.negative.api.spec.ts:15`](../tests/api/auth/crm-auth.negative.api.spec.ts#L15) |
| `API-AUTH-003` | `auth` | Rejects empty and malformed login payloads | `@ds_crm_api` `@regression` `@negative` `@prod_safe` `@auth` `@boundary` | normal | [`tests/api/auth/crm-auth.negative.api.spec.ts:27`](../tests/api/auth/crm-auth.negative.api.spec.ts#L27) |
| `API-REG-001` | `contractors` | Creates a new contractor via CRM API with dynamic specializations, verifies persistence, and cleans up | `@ds_crm_api` `@regression` `@positive` `@mutating` `@registration` | normal | [`tests/api/contractors/contractor-registration.positive.api.spec.ts:37`](../tests/api/contractors/contractor-registration.positive.api.spec.ts#L37) |
| `API-REG-002` | `contractors` | Rejects self-registration with 400 when required fields are missing or empty | `@ds_api` `@ds_crm_api` `@regression` `@negative` `@boundary` `@mutating` `@registration` | normal | [`tests/api/contractors/contractor-registration.negative.api.spec.ts:27`](../tests/api/contractors/contractor-registration.negative.api.spec.ts#L27) |
| `API-REG-003` | `contractors` | Rejects boundary phone formats, oversized name (>250), oversized city (>100), and invalid category UUIDs | `@ds_api` `@ds_crm_api` `@regression` `@negative` `@boundary` `@mutating` `@registration` | normal | [`tests/api/contractors/contractor-registration.negative.api.spec.ts:57`](../tests/api/contractors/contractor-registration.negative.api.spec.ts#L57) |
| `API-REG-004` | `contractors` | Rejects duplicate phone registration for already existing Contractor 1 with 400/409 | `@ds_api` `@ds_crm_api` `@regression` `@negative` `@boundary` `@mutating` `@registration` | normal | [`tests/api/contractors/contractor-registration.negative.api.spec.ts:146`](../tests/api/contractors/contractor-registration.negative.api.spec.ts#L146) |
| `API-REG-005` | `contractors` | Rejects null, literal "undefined"/"null", type confusion, whitespace-only, and invalid enum payloads on self-registration | `@ds_api` `@ds_crm_api` `@regression` `@negative` `@boundary` `@mutating` `@registration` | normal | [`tests/api/contractors/contractor-registration.negative.api.spec.ts:163`](../tests/api/contractors/contractor-registration.negative.api.spec.ts#L163) |
| `API-REG-006` | `contractors` | Rejects null, literal "undefined", type confusion, and boundary payloads on CRM contractor create | `@ds_api` `@ds_crm_api` `@regression` `@negative` `@boundary` `@mutating` `@registration` | normal | [`tests/api/contractors/contractor-registration.negative.api.spec.ts:274`](../tests/api/contractors/contractor-registration.negative.api.spec.ts#L274) |
| `API-REG-007` | `contractors` | Boundary (Max Collection): Creates contractor with ALL approved specializations, verifies persistence, and cleans up | `@ds_crm_api` `@regression` `@positive` `@mutating` `@registration` `@boundary` | normal | [`tests/api/contractors/contractor-registration.positive.api.spec.ts:97`](../tests/api/contractors/contractor-registration.positive.api.spec.ts#L97) |
| `API-REG-008` | `contractors` | Rejects non-leaf Level-0 (group) and Level-1 (subgroup) category UUIDs on contractor registration | `@ds_api` `@ds_crm_api` `@regression` `@negative` `@boundary` `@mutating` `@registration` | normal | [`tests/api/contractors/contractor-registration.negative.api.spec.ts:341`](../tests/api/contractors/contractor-registration.negative.api.spec.ts#L341) |
| `API-SEC-001` | `security` | Protected CRM and Contractor endpoints reject unauthenticated requests with 401 | `@ds_api` `@ds_crm_api` `@security` `@regression` `@negative` `@mutating` `@auth` | normal | [`tests/api/security/auth-security.negative.api.spec.ts:28`](../tests/api/security/auth-security.negative.api.spec.ts#L28) |
| `API-SEC-002` | `security` | BFLA: Contractor JWT cannot access CRM Agent or CRM Contractor endpoints | `@ds_api` `@ds_crm_api` `@security` `@regression` `@negative` `@mutating` `@auth` | normal | [`tests/api/security/auth-security.negative.api.spec.ts:44`](../tests/api/security/auth-security.negative.api.spec.ts#L44) |
| `API-SEC-003` | `security` | Login and OTP endpoints resist SQLi, XSS, oversized, and boundary inputs without 500 or stack leaks | `@ds_api` `@ds_crm_api` `@security` `@regression` `@negative` `@mutating` `@auth` `@boundary` | normal | [`tests/api/security/auth-security.negative.api.spec.ts:62`](../tests/api/security/auth-security.negative.api.spec.ts#L62) |
| `API-SEC-004` | `security` | OTP Bypass & Mass Assignment Check: Direct POST /v1/users/contractor/ without OTP verification MUST be rejected | `@ds_api` `@ds_crm_api` `@security` `@regression` `@negative` `@mutating` `@registration` | normal | [`tests/api/security/registration-security.negative.api.spec.ts:36`](../tests/api/security/registration-security.negative.api.spec.ts#L36) |
| `API-SEC-005` | `security` | BFLA & Unauthenticated Access: CRM contractor endpoints reject anonymous requests and Contractor JWT | `@ds_api` `@ds_crm_api` `@security` `@regression` `@negative` `@mutating` `@registration` | normal | [`tests/api/security/registration-security.negative.api.spec.ts:63`](../tests/api/security/registration-security.negative.api.spec.ts#L63) |
| `API-SEC-006` | `security` | Registration endpoint rejects SQLi, XSS, and oversized fuzz payloads with 4xx without 5xx or stack leaks | `@ds_api` `@ds_crm_api` `@security` `@regression` `@negative` `@mutating` `@registration` | normal | [`tests/api/security/registration-security.negative.api.spec.ts:115`](../tests/api/security/registration-security.negative.api.spec.ts#L115) |

