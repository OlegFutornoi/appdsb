# APPDS — Test Registry

> Auto-generated from `tests/{mobile,web,api}`. Do not edit manually — run `npm run registry:sync`.

## Summary

- **Total tests:** 210
- **By domain:** DS API: 89 | Infra: 14 | DS CRM Web: 18 | DS: 11 | DSB API: 42 | DSB: 6 | DSB CRM Web: 15 | DS E2E: 13 | DS HR Web: 2
- **By tag:** `@ds_api`: 80 | `@smoke`: 57 | `@regression`: 188 | `@positive`: 127 | `@mutating`: 134 | `@orders`: 129 | `@negative`: 83 | `@boundary`: 49 | `@security`: 57 | `@auth`: 20 | `@ds_crm_api`: 35 | `@prod`: 54 | `@prod_safe`: 76 | `@registration`: 13 | `@ds_crm`: 18 | `@ds`: 24 | `@launch`: 9 | `@dsb_crm_api`: 25 | `@profile`: 24 | `@dsb_api`: 17 | `@dsb`: 6 | `@dsb_crm`: 15 | `@e2e`: 13 | `@ds_hr`: 2

## DS (11)

| ID | Feature | Test Case | Tags | Severity | Spec |
| --- | --- | --- | --- | --- | --- |
| `DS-AUTH-001` | `auth` | should log in with phone + OTP, match backend profile, and preserve session across background/relaunch | `@ds` `@prod` `@prod_safe` `@smoke` `@regression` `@positive` `@auth` | blocker | [`tests/mobile/ds/specs/auth/phone-otp-login.positive.spec.ts:55`](../tests/mobile/ds/specs/auth/phone-otp-login.positive.spec.ts#L55) |
| `DS-AUTH-002` | `auth` | should block progression to OTP when phone number is incomplete (8 digits) | `@ds` `@prod` `@prod_safe` `@regression` `@negative` `@boundary` `@auth` | normal | [`tests/mobile/ds/specs/auth/phone-otp-login.negative.spec.ts:40`](../tests/mobile/ds/specs/auth/phone-otp-login.negative.spec.ts#L40) |
| `DS-INVUI-001` | `crm-invites` | 1-shift CRM invite (n+1): pulsing badges, "Запрошені" tab, direct accept, badges cleared | `@ds` `@regression` `@positive` `@mutating` `@orders` | critical | [`tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts:139`](../tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts#L139) |
| `DS-INVUI-002` | `crm-invites` | 4-shift same-day CRM invite (n+1): pulsing badges, "Запрошені" tab, accept opens shift list, badges cleared | `@ds` `@regression` `@positive` `@mutating` `@orders` | critical | [`tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts:175`](../tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts#L175) |
| `DS-INVUI-003` | `crm-invites` | 1-day CRM invite (n+1): Decline flow ("Відмовитися" -> reason -> "Надіслати"), backend rejected, badges cleared | `@ds` `@regression` `@positive` `@mutating` `@orders` | critical | [`tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts:219`](../tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts#L219) |
| `DS-INVUI-004` | `crm-invites` | Multi-day CRM invite (5 days, n+1..n+5): Accept opens shift picker, select day & shift -> confirm, badges cleared | `@ds` `@regression` `@positive` `@mutating` `@orders` | critical | [`tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts:256`](../tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts#L256) |
| `DS-INVUI-005` | `crm-invites` | Multi-day CRM invite (5 days, n+1..n+5): Decline flow ("Відмовитися" -> reason -> "Надіслати"), backend rejected, badges cleared | `@ds` `@regression` `@positive` `@mutating` `@orders` | critical | [`tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts:305`](../tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts#L305) |
| `DS-INVUI-006` | `crm-invites` | Pulsing orange badges lifecycle: appear on new invite and disappear when skipped/dismissed | `@ds` `@regression` `@positive` `@mutating` `@orders` | normal | [`tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts:350`](../tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts#L350) |
| `DS-REG-001` | `registration` | should register Contractor 2 via mobile UI with generated data, verify in CRM, and clean up | `@ds` `@smoke` `@regression` `@positive` `@mutating` `@registration` | blocker | [`tests/mobile/ds/specs/registration/contractor-registration.positive.spec.ts:54`](../tests/mobile/ds/specs/registration/contractor-registration.positive.spec.ts#L54) |
| `DS-REG-002` | `registration` | should show all required field errors on empty submit and prevent registration bypass on relaunch | `@ds` `@regression` `@negative` `@security` `@mutating` `@registration` | critical | [`tests/mobile/ds/specs/registration/contractor-registration.negative.spec.ts:52`](../tests/mobile/ds/specs/registration/contractor-registration.negative.spec.ts#L52) |
| `DS-SMOKE-001` | `smoke` | should launch the TestFlight app and render UI hierarchy | `@ds` `@prod` `@prod_safe` `@smoke` `@positive` `@launch` | blocker | [`tests/mobile/ds/specs/smoke/app-launch.spec.ts:17`](../tests/mobile/ds/specs/smoke/app-launch.spec.ts#L17) |

## DSB (6)

| ID | Feature | Test Case | Tags | Severity | Spec |
| --- | --- | --- | --- | --- | --- |
| `DSB-INVUI-001` | `crm-invites` | 1-day invite: Accept directly without calendar picker, backend confirmed, badges cleared | `@dsb` `@regression` `@positive` `@mutating` `@orders` | critical | [`tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts:206`](../tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts#L206) |
| `DSB-INVUI-002` | `crm-invites` | 1-day invite: Decline flow ("Відмовитися" -> reason -> "Надіслати"), backend rejected, badges cleared | `@dsb` `@regression` `@positive` `@mutating` `@orders` | critical | [`tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts:277`](../tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts#L277) |
| `DSB-INVUI-003` | `crm-invites` | Multi-day invite (5 days, n+1..n+5): Accept opens calendar picker, select day & shift -> confirm, badges cleared | `@dsb` `@regression` `@positive` `@mutating` `@orders` | critical | [`tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts:347`](../tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts#L347) |
| `DSB-INVUI-004` | `crm-invites` | Multi-day invite (5 days, n+1..n+5): Decline flow ("Відмовитися" -> reason -> "Надіслати"), backend rejected, badges cleared | `@dsb` `@regression` `@positive` `@mutating` `@orders` | critical | [`tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts:421`](../tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts#L421) |
| `DSB-INVUI-005` | `crm-invites` | Pulsing orange badges lifecycle: appear on new invite and disappear when skipped/dismissed | `@dsb` `@regression` `@positive` `@mutating` `@orders` | normal | [`tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts:494`](../tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts#L494) |
| `DSB-SMOKE-001` | `smoke` | should launch the TestFlight app and render UI hierarchy | `@dsb` `@smoke` `@positive` `@prod_safe` `@launch` | blocker | [`tests/mobile/dsb/specs/smoke/app-launch.spec.ts:7`](../tests/mobile/dsb/specs/smoke/app-launch.spec.ts#L7) |

