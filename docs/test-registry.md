# APPDS — Test Registry

> Auto-generated from `tests/{mobile,web,api}`. Do not edit manually — run `npm run registry:sync`.

## Summary

- **Total tests:** 21
- **By domain:** API: 15 | DS: 5 | DSB: 1
- **By tag:** `@smoke`: 6 | `@regression`: 19 | `@negative`: 15 | `@boundary`: 8 | `@security`: 7

## DS (5)

| ID | Feature | Test Case | Tags | Severity | Spec |
| --- | --- | --- | --- | --- | --- |
| `DS-AUTH-001` | `auth` | should log in with phone + OTP, match backend profile, and preserve session across background/relaunch | `@smoke` `@regression` | blocker | [`tests/mobile/ds/specs/auth/phone-otp-login.positive.spec.ts:33`](../tests/mobile/ds/specs/auth/phone-otp-login.positive.spec.ts#L33) |
| `DS-AUTH-002` | `auth` | should block progression to OTP when phone number is incomplete (8 digits) | `@regression` `@negative` `@boundary` | normal | [`tests/mobile/ds/specs/auth/phone-otp-login.negative.spec.ts:30`](../tests/mobile/ds/specs/auth/phone-otp-login.negative.spec.ts#L30) |
| `DS-REG-001` | `registration` | should register Contractor 2 via mobile UI with generated data, verify in CRM, and clean up | `@smoke` `@regression` | blocker | [`tests/mobile/ds/specs/registration/contractor-registration.positive.spec.ts:46`](../tests/mobile/ds/specs/registration/contractor-registration.positive.spec.ts#L46) |
| `DS-REG-002` | `registration` | should show all required field errors on empty submit and prevent registration bypass on relaunch | `@regression` `@negative` `@security` | critical | [`tests/mobile/ds/specs/registration/contractor-registration.negative.spec.ts:39`](../tests/mobile/ds/specs/registration/contractor-registration.negative.spec.ts#L39) |
| `DS-SMOKE-001` | `smoke` | should launch the TestFlight app and render UI hierarchy | `@smoke` | blocker | [`tests/mobile/ds/specs/smoke/app-launch.spec.ts:5`](../tests/mobile/ds/specs/smoke/app-launch.spec.ts#L5) |

## DSB (1)

| ID | Feature | Test Case | Tags | Severity | Spec |
| --- | --- | --- | --- | --- | --- |
| `DSB-SMOKE-001` | `smoke` | should launch the TestFlight app and render UI hierarchy | `@smoke` | blocker | [`tests/mobile/dsb/specs/smoke/app-launch.spec.ts:5`](../tests/mobile/dsb/specs/smoke/app-launch.spec.ts#L5) |

## API (15)

| ID | Feature | Test Case | Tags | Severity | Spec |
| --- | --- | --- | --- | --- | --- |
| `API-AUTH-001` | `auth` | CRM Agent can authenticate and fetch orders matching Zod contract | `@smoke` `@regression` | normal | [`tests/api/auth/crm-auth.positive.api.spec.ts:17`](../tests/api/auth/crm-auth.positive.api.spec.ts#L17) |
| `API-AUTH-002` | `auth` | Rejects invalid CRM credentials with 400/401 | `@regression` `@negative` `@smoke` | normal | [`tests/api/auth/crm-auth.negative.api.spec.ts:15`](../tests/api/auth/crm-auth.negative.api.spec.ts#L15) |
| `API-AUTH-003` | `auth` | Rejects empty and malformed login payloads | `@regression` `@negative` `@boundary` | normal | [`tests/api/auth/crm-auth.negative.api.spec.ts:27`](../tests/api/auth/crm-auth.negative.api.spec.ts#L27) |
| `API-REG-001` | `contractors` | Creates a new contractor via CRM API with dynamic specializations, verifies persistence, and cleans up | `@regression` | normal | [`tests/api/contractors/contractor-registration.positive.api.spec.ts:22`](../tests/api/contractors/contractor-registration.positive.api.spec.ts#L22) |
| `API-REG-002` | `contractors` | Rejects self-registration when required fields are missing or empty | `@regression` `@negative` `@boundary` | normal | [`tests/api/contractors/contractor-registration.negative.api.spec.ts:16`](../tests/api/contractors/contractor-registration.negative.api.spec.ts#L16) |
| `API-REG-003` | `contractors` | Rejects boundary phone formats, oversized name (>250), and invalid category UUIDs | `@regression` `@negative` `@boundary` | normal | [`tests/api/contractors/contractor-registration.negative.api.spec.ts:35`](../tests/api/contractors/contractor-registration.negative.api.spec.ts#L35) |
| `API-REG-004` | `contractors` | Rejects duplicate phone registration for already existing Contractor 1 | `@regression` `@negative` `@boundary` | normal | [`tests/api/contractors/contractor-registration.negative.api.spec.ts:95`](../tests/api/contractors/contractor-registration.negative.api.spec.ts#L95) |
| `API-REG-005` | `contractors` | Rejects null, literal "undefined"/"null", type confusion, whitespace-only, and invalid enum payloads on self-registration | `@regression` `@negative` `@boundary` | normal | [`tests/api/contractors/contractor-registration.negative.api.spec.ts:111`](../tests/api/contractors/contractor-registration.negative.api.spec.ts#L111) |
| `API-REG-006` | `contractors` | Rejects null, literal "undefined", type confusion, and boundary payloads on CRM contractor create | `@regression` `@negative` `@boundary` | normal | [`tests/api/contractors/contractor-registration.negative.api.spec.ts:208`](../tests/api/contractors/contractor-registration.negative.api.spec.ts#L208) |
| `API-SEC-001` | `security` | Protected CRM and Contractor endpoints reject unauthenticated requests with 401 | `@security` `@regression` `@negative` | normal | [`tests/api/security/auth-security.negative.api.spec.ts:28`](../tests/api/security/auth-security.negative.api.spec.ts#L28) |
| `API-SEC-002` | `security` | BFLA: Contractor JWT cannot access CRM Agent or CRM Contractor endpoints | `@security` `@regression` `@negative` | normal | [`tests/api/security/auth-security.negative.api.spec.ts:44`](../tests/api/security/auth-security.negative.api.spec.ts#L44) |
| `API-SEC-003` | `security` | Login and OTP endpoints resist SQLi, XSS, oversized, and boundary inputs without 500 or stack leaks | `@security` `@regression` `@negative` `@boundary` | normal | [`tests/api/security/auth-security.negative.api.spec.ts:62`](../tests/api/security/auth-security.negative.api.spec.ts#L62) |
| `API-SEC-004` | `security` | OTP Bypass Check: Direct POST /v1/users/contractor/ without OTP verification MUST be rejected | `@security` `@regression` `@negative` | normal | [`tests/api/security/registration-security.negative.api.spec.ts:26`](../tests/api/security/registration-security.negative.api.spec.ts#L26) |
| `API-SEC-005` | `security` | BFLA: Contractor JWT cannot create or delete contractors via CRM endpoints | `@security` `@regression` `@negative` | normal | [`tests/api/security/registration-security.negative.api.spec.ts:47`](../tests/api/security/registration-security.negative.api.spec.ts#L47) |
| `API-SEC-006` | `security` | Registration endpoint resists SQLi, XSS, and oversized fuzz payloads without 5xx or stack leaks | `@security` `@regression` `@negative` | normal | [`tests/api/security/registration-security.negative.api.spec.ts:74`](../tests/api/security/registration-security.negative.api.spec.ts#L74) |

