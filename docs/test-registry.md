# APPDS — Test Registry

> Auto-generated from `tests/{mobile,web,api}`. Do not edit manually — run `npm run registry:sync`.

## Summary

- **Total tests:** 10
- **By domain:** API: 6 | DS: 3 | DSB: 1
- **By tag:** `@smoke`: 5 | `@regression`: 8 | `@negative`: 6 | `@boundary`: 3 | `@security`: 3

## DS (3)

| ID | Feature | Test Case | Tags | Severity | Spec |
| --- | --- | --- | --- | --- | --- |
| `DS-AUTH-001` | `auth` | should log in with phone + OTP, match backend profile, and preserve session across background/relaunch | `@smoke` `@regression` | blocker | [`tests/mobile/ds/specs/auth/phone-otp-login.positive.spec.ts:33`](../tests/mobile/ds/specs/auth/phone-otp-login.positive.spec.ts#L33) |
| `DS-AUTH-002` | `auth` | should block progression to OTP when phone number is incomplete (8 digits) | `@regression` `@negative` `@boundary` | normal | [`tests/mobile/ds/specs/auth/phone-otp-login.negative.spec.ts:30`](../tests/mobile/ds/specs/auth/phone-otp-login.negative.spec.ts#L30) |
| `DS-SMOKE-001` | `smoke` | should launch the TestFlight app and render UI hierarchy | `@smoke` | blocker | [`tests/mobile/ds/specs/smoke/app-launch.spec.ts:5`](../tests/mobile/ds/specs/smoke/app-launch.spec.ts#L5) |

## DSB (1)

| ID | Feature | Test Case | Tags | Severity | Spec |
| --- | --- | --- | --- | --- | --- |
| `DSB-SMOKE-001` | `smoke` | should launch the TestFlight app and render UI hierarchy | `@smoke` | blocker | [`tests/mobile/dsb/specs/smoke/app-launch.spec.ts:5`](../tests/mobile/dsb/specs/smoke/app-launch.spec.ts#L5) |

## API (6)

| ID | Feature | Test Case | Tags | Severity | Spec |
| --- | --- | --- | --- | --- | --- |
| `API-AUTH-001` | `auth` | CRM Agent can authenticate and fetch orders matching Zod contract | `@smoke` `@regression` | normal | [`tests/api/auth/crm-auth.positive.api.spec.ts:17`](../tests/api/auth/crm-auth.positive.api.spec.ts#L17) |
| `API-AUTH-002` | `auth` | Rejects invalid CRM credentials with 400/401 | `@regression` `@negative` `@smoke` | normal | [`tests/api/auth/crm-auth.negative.api.spec.ts:15`](../tests/api/auth/crm-auth.negative.api.spec.ts#L15) |
| `API-AUTH-003` | `auth` | Rejects empty and malformed login payloads | `@regression` `@negative` `@boundary` | normal | [`tests/api/auth/crm-auth.negative.api.spec.ts:27`](../tests/api/auth/crm-auth.negative.api.spec.ts#L27) |
| `API-SEC-001` | `security` | Protected CRM and Contractor endpoints reject unauthenticated requests with 401 | `@security` `@regression` `@negative` | normal | [`tests/api/security/auth-security.negative.api.spec.ts:28`](../tests/api/security/auth-security.negative.api.spec.ts#L28) |
| `API-SEC-002` | `security` | BFLA: Contractor JWT cannot access CRM Agent or CRM Contractor endpoints | `@security` `@regression` `@negative` | normal | [`tests/api/security/auth-security.negative.api.spec.ts:44`](../tests/api/security/auth-security.negative.api.spec.ts#L44) |
| `API-SEC-003` | `security` | Login and OTP endpoints resist SQLi, XSS, oversized, and boundary inputs without 500 or stack leaks | `@security` `@regression` `@negative` `@boundary` | normal | [`tests/api/security/auth-security.negative.api.spec.ts:62`](../tests/api/security/auth-security.negative.api.spec.ts#L62) |

