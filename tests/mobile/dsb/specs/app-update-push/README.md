# DSB iOS App Update Push — `app_version` Sync & Device Lifecycle (`#23382`)

> **Source of Truth:** Redmine [#23382](https://redmine.eco-n-tech.co.uk/issues/23382) + companion [#23667](https://redmine.eco-n-tech.co.uk/issues/23667)

## Run Commands

| Scenario / Suite                            | CLI Command                                                                                                                                       |
| :------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| Full DSB iOS `app_version` suite (`dev`)    | `npm run run:tests -- dsb --env=dev --spec=tests/mobile/dsb/specs/app-update-push/app-update-push.positive.spec.ts`                               |
| `app_version` relaunch sync only (`dev`)    | `npm run run:tests -- dsb --env=dev --spec=tests/mobile/dsb/specs/app-update-push/app-update-push.positive.spec.ts --mochaOpts.grep=DSB-PUSH-009` |
| Single-device login/logout fix only (`dev`) | `npm run run:tests -- dsb --env=dev --spec=tests/mobile/dsb/specs/app-update-push/app-update-push.positive.spec.ts --mochaOpts.grep=DSB-PUSH-010` |

## Coverage Summary

- **`app-update-push.positive.spec.ts`** (`@dsb`, `@mutating`, `@regression`, `@positive`, `@auth`):
    - `[DSB-PUSH-009]` Verifies DSB iOS registers an `ios` device with non-empty `app_version`, then mutates `app_version` to a marker via API, cold-relaunches the app (`relaunchApp`), and asserts via `pollUntil` that the app automatically re-syncs its real build `app_version` on the same device `id`.
    - `[DSB-PUSH-010]` Verifies the double-registration fix: fresh login creates **exactly 1** device record for the iPhone (not 2) with `device_type: "ios"` and non-empty `app_version`, and logging out via `DsbProfileScreen.logout()` removes that record from `GET /v1/notifications/uids/`.
