# DSB App Update Push — Device `app_version` API & Django Admin Tests (`#23382`)

> **Source of Truth:** Redmine [#23382](https://redmine.eco-n-tech.co.uk/issues/23382) + companion [#23667](https://redmine.eco-n-tech.co.uk/issues/23667)

## Run Commands

| Scenario / Suite                       | CLI Command                                                                                                    |
| :------------------------------------- | :------------------------------------------------------------------------------------------------------------- |
| Full API suite (`dev`)                 | `npm run run:tests -- api --env=dev --spec=tests/api/dsb/app-update-push`                                      |
| Positive API + Django Admin (`dev`)    | `npm run run:tests -- api --env=dev --spec=tests/api/dsb/app-update-push/app-update-push.positive.api.spec.ts` |
| Negative, BVA & OWASP Security (`dev`) | `npm run run:tests -- api --env=dev --spec=tests/api/dsb/app-update-push/app-update-push.negative.api.spec.ts` |
| Full API suite (`staging`)             | `npm run run:tests -- api --env=staging --spec=tests/api/dsb/app-update-push`                                  |

## Coverage Summary

- **`app-update-push.positive.api.spec.ts`** (`@dsb_api`, `@mutating`, `@smoke`/`@regression`, `@positive`):
    - `[DSB-PUSH-001]` Registers new `ios` and `android` devices with `app_version` (`201`), validates Zod schema (`deviceUidSchema`), and confirms persistence in `GET` list & detail.
    - `[DSB-PUSH-002]` Re-registers existing `device_id` with a new `app_version` and different `device_type` (`200`), verifying only `app_version` updates while `id` and `device_type` remain unchanged, plus idempotent re-send.
    - `[DSB-PUSH-003]` Upgrades legacy device created without `app_version` (`null`) and validates max-length `255`-char boundary persistence via `GET`.
    - `[DSB-PUSH-004]` Verifies `column-app_version` and stored value in DSB Django Admin `/notification/device/`.
- **`app-update-push.negative.api.spec.ts`** (`@dsb_api`, `@mutating`, `@regression`, `@negative`/`@boundary`/`@security`):
    - `[DSB-PUSH-005]` Legacy backward-compatibility: re-registering existing `device_id` without `app_version`, or with `""`, `null`, `"   "` returns `400` (`Device already exists.`) without mutating stored `app_version`.
    - `[DSB-PUSH-006]` BVA & method validation: `256`-char `app_version`, missing/empty/null `device_id`, object type-confusion, invalid `device_type` (`400`), `PATCH`/collection `DELETE` (`405`), nil UUID (`404`), and post-probe persistence check.
    - `[DSB-PUSH-007]` OWASP AuthN (`401` on missing/malformed JWT), BOPLA mass-assignment (`user` ignored), and fuzzing (`SQLi`, `XSS`, `2048`-char, `\u0000` → `400`/`422`, zero server info leak).
    - `[DSB-PUSH-008]` OWASP BOLA/IDOR: Actor B receives `404` on `GET`/`DELETE` and `400` on `POST` overwrite of Actor A's device while Actor A's record stays intact.
