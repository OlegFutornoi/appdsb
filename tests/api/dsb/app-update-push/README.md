# DSB App Update Push — Device `app_version` API Tests (`#23382`)

## Run Commands

| Scenario                                | Command                                                                                                              |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Positive + Django Admin check (dev)     | `npm run run:tests -- api --env=dev --spec="tests/api/dsb/app-update-push/app-update-push.positive.api.spec.ts"`     |
| Positive + Django Admin check (staging) | `npm run run:tests -- api --env=staging --spec="tests/api/dsb/app-update-push/app-update-push.positive.api.spec.ts"` |
| Negative, BVA & Security (dev)          | `npm run run:tests -- api --env=dev --spec="tests/api/dsb/app-update-push/app-update-push.negative.api.spec.ts"`     |
| Negative, BVA & Security (staging)      | `npm run run:tests -- api --env=staging --spec="tests/api/dsb/app-update-push/app-update-push.negative.api.spec.ts"` |
| All DSB App Update Push API tests       | `npm run run:tests -- api --env=dev --spec=tests/api/dsb/app-update-push`                                            |

## Coverage

- **`app-update-push.positive.api.spec.ts`**:
    - `[DSB-PUSH-001]` Registers new `ios` and `android` devices with `app_version` (`201`) and validates Zod contracts + `GET` list/detail persistence.
    - `[DSB-PUSH-002]` Re-registers an existing `device_id` with a new `app_version` and different `device_type` (`200`), proving only `app_version` updates while `id` and `device_type` remain unchanged, plus idempotent re-send of the same version.
    - `[DSB-PUSH-003]` Verifies legacy device creation without `app_version` (`201`, `app_version: null`), clean upgrade to non-null `app_version` (`200`), and max-length boundary (`255` chars).
    - `[DSB-PUSH-004]` Verifies persisted `app_version` column & value in DSB Django Admin (`/notification/device/`).
- **`app-update-push.negative.api.spec.ts`**:
    - `[DSB-PUSH-005]` Verifies backward compatibility: re-registering an existing `device_id` without `app_version` or with `""`, `null`, or `"   "` returns `400` (`Device already exists.`) without mutating stored `app_version`.
    - `[DSB-PUSH-006]` Verifies BVA & validation: `app_version` length `256` (`400`), missing/empty/null `device_id` (`400`), object type-confusion on `app_version` (`400`), invalid `device_type` (`"web"`, `"windows_phone"` → `400`), unsupported `PATCH` / collection `DELETE` (`405`), and non-existent UUID (`404`).
    - `[DSB-PUSH-007]` Verifies OWASP AuthN (`401` unauthenticated), Mass Assignment (`user` ignored), and SQLi/XSS/oversized/null-byte fuzzing (`4xx`, zero info leaks).
    - `[DSB-PUSH-008]` Verifies OWASP BOLA/IDOR: Contractor 2 cannot `GET`/`DELETE` (`404`) or hijack/overwrite (`400`) Contractor 1's device.
