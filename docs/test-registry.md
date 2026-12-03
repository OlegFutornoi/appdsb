# APPDS — Test Registry

> Auto-generated from `tests/{mobile,web,api}`. Do not edit manually — run `npm run registry:sync`.

## Summary

- **Total tests:** 160
- **By domain:** DS API: 73 | Infra: 14 | DS CRM Web: 8 | DS: 8 | DSB API: 28 | DSB: 6 | DSB CRM Web: 10 | DS E2E: 13
- **By tag:** `@ds_api`: 71 | `@smoke`: 47 | `@regression`: 144 | `@positive`: 95 | `@mutating`: 99 | `@orders`: 83 | `@negative`: 65 | `@boundary`: 37 | `@security`: 39 | `@auth`: 20 | `@ds_crm_api`: 28 | `@prod`: 50 | `@prod_safe`: 61 | `@registration`: 13 | `@ds_crm`: 8 | `@ds`: 21 | `@launch`: 9 | `@dsb_crm_api`: 18 | `@profile`: 24 | `@dsb_api`: 10 | `@dsb`: 6 | `@dsb_crm`: 10 | `@e2e`: 13

## DS (8)

| ID | Feature | Test Case | Tags | Severity | Spec |
| --- | --- | --- | --- | --- | --- |
| `DS-AUTH-001` | `auth` | should log in with phone + OTP, match backend profile, and preserve session across background/relaunch | `@ds` `@prod` `@prod_safe` `@smoke` `@regression` `@positive` `@auth` | blocker | [`tests/mobile/ds/specs/auth/phone-otp-login.positive.spec.ts:62`](../tests/mobile/ds/specs/auth/phone-otp-login.positive.spec.ts#L62) |
| `DS-AUTH-002` | `auth` | should block progression to OTP when phone number is incomplete (8 digits) | `@ds` `@prod` `@prod_safe` `@regression` `@negative` `@boundary` `@auth` | normal | [`tests/mobile/ds/specs/auth/phone-otp-login.negative.spec.ts:48`](../tests/mobile/ds/specs/auth/phone-otp-login.negative.spec.ts#L48) |
| `DS-INVUI-001` | `crm-invites` | 1-shift CRM invite (tomorrow): pulsing badges, "Запрошені" tab, direct accept | `@prod` `@ds` `@regression` `@positive` `@mutating` `@orders` | critical | [`tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts:146`](../tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts#L146) |
| `DS-INVUI-002` | `crm-invites` | 4-shift CRM invite (tomorrow, same day): pulsing badges, "Запрошені" tab, accept opens shift list | `@prod` `@ds` `@regression` `@positive` `@mutating` `@orders` | critical | [`tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts:191`](../tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts#L191) |
| `DS-INVUI-003` | `crm-invites` | Interact with CRM invite clears pulsing badges on both Tasks tab and "Запрошені" tab | `@prod` `@ds` `@regression` `@positive` `@mutating` `@orders` | normal | [`tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts:245`](../tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts#L245) |
| `DS-REG-001` | `registration` | should register Contractor 2 via mobile UI with generated data, verify in CRM, and clean up | `@ds` `@smoke` `@regression` `@positive` `@mutating` `@registration` | blocker | [`tests/mobile/ds/specs/registration/contractor-registration.positive.spec.ts:61`](../tests/mobile/ds/specs/registration/contractor-registration.positive.spec.ts#L61) |
| `DS-REG-002` | `registration` | should show all required field errors on empty submit and prevent registration bypass on relaunch | `@ds` `@regression` `@negative` `@security` `@mutating` `@registration` | critical | [`tests/mobile/ds/specs/registration/contractor-registration.negative.spec.ts:59`](../tests/mobile/ds/specs/registration/contractor-registration.negative.spec.ts#L59) |
| `DS-SMOKE-001` | `smoke` | should launch the TestFlight app and render UI hierarchy | `@ds` `@prod` `@prod_safe` `@smoke` `@positive` `@launch` | blocker | [`tests/mobile/ds/specs/smoke/app-launch.spec.ts:17`](../tests/mobile/ds/specs/smoke/app-launch.spec.ts#L17) |

## DSB (6)

| ID | Feature | Test Case | Tags | Severity | Spec |
| --- | --- | --- | --- | --- | --- |
| `DSB-INVUI-001` | `crm-invites` | 1-day invite: Accept directly without calendar picker, backend confirmed, badges cleared | `@dsb` `@regression` `@positive` `@mutating` `@orders` | critical | [`tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts:202`](../tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts#L202) |
| `DSB-INVUI-002` | `crm-invites` | 1-day invite: Decline flow ("Відмовитися" -> reason -> "Надіслати"), backend rejected, badges cleared | `@dsb` `@regression` `@negative` `@mutating` `@orders` | critical | [`tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts:273`](../tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts#L273) |
| `DSB-INVUI-003` | `crm-invites` | Multi-day invite (5 days, n+1..n+5): Accept opens calendar picker, select day & shift -> confirm, badges cleared | `@dsb` `@regression` `@positive` `@mutating` `@orders` | critical | [`tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts:343`](../tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts#L343) |
| `DSB-INVUI-004` | `crm-invites` | Multi-day invite (5 days, n+1..n+5): Decline flow ("Відмовитися" -> reason -> "Надіслати"), backend rejected, badges cleared | `@dsb` `@regression` `@negative` `@mutating` `@orders` | critical | [`tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts:414`](../tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts#L414) |
| `DSB-INVUI-005` | `crm-invites` | Pulsing orange badges lifecycle: appear on new invite and disappear when skipped/dismissed | `@dsb` `@regression` `@positive` `@mutating` `@orders` | normal | [`tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts:482`](../tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts#L482) |
| `DSB-SMOKE-001` | `smoke` | should launch the TestFlight app and render UI hierarchy | `@dsb` `@smoke` `@positive` `@prod_safe` `@launch` | blocker | [`tests/mobile/dsb/specs/smoke/app-launch.spec.ts:7`](../tests/mobile/dsb/specs/smoke/app-launch.spec.ts#L7) |

