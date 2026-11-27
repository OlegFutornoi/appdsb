# APPDS — Test Registry

> Auto-generated from `DS/specs/`, `DSB/specs/`, `admin/specs/`, and `e2e/specs/`. Do not edit manually — run `npm run registry:sync`.

## Summary

- **Total tests:** 5
- **By domain:** Admin API: 2 | DS: 2 | DSB: 1
- **By tag:** `@smoke`: 5 | `@regression`: 3 | `@negative`: 1

## DS (2)

| ID | Feature | Test Case | Tags | Severity | Spec |
| --- | --- | --- | --- | --- | --- |
| `DS-AUTH-001` | `auth` | should log in with contractor phone number and OTP code | `@smoke` `@regression` | blocker | [`DS/specs/auth/phone-otp-login.spec.ts:31`](../DS/specs/auth/phone-otp-login.spec.ts#L31) |
| `DS-SMOKE-001` | `smoke` | should launch the TestFlight app and render UI hierarchy | `@smoke` | blocker | [`DS/specs/smoke/app-launch.spec.ts:5`](../DS/specs/smoke/app-launch.spec.ts#L5) |

## DSB (1)

| ID | Feature | Test Case | Tags | Severity | Spec |
| --- | --- | --- | --- | --- | --- |
| `DSB-SMOKE-001` | `smoke` | should launch the TestFlight app and render UI hierarchy | `@smoke` | blocker | [`DSB/specs/smoke/app-launch.spec.ts:5`](../DSB/specs/smoke/app-launch.spec.ts#L5) |

## Admin API (2)

| ID | Feature | Test Case | Tags | Severity | Spec |
| --- | --- | --- | --- | --- | --- |
| `ADMIN-AUTH-001` | `auth` | CRM Agent can authenticate and fetch orders | `@smoke` `@regression` | normal | [`admin/specs/auth/crm-auth.api.spec.ts:21`](../admin/specs/auth/crm-auth.api.spec.ts#L21) |
| `ADMIN-AUTH-002` | `auth` | Rejects invalid CRM credentials with 400/401 | `@smoke` `@regression` `@negative` | normal | [`admin/specs/auth/crm-auth.api.spec.ts:41`](../admin/specs/auth/crm-auth.api.spec.ts#L41) |

