# DSB Notification Device `app_version` API Smoke Tests (`#23667`)

> **Source of Truth:** Redmine [#23667](https://redmine.eco-n-tech.co.uk/issues/23667)

## Run Commands

| Scenario / Suite                      | Command                                                                   |
| :------------------------------------ | :------------------------------------------------------------------------ |
| `app_version` smoke (`staging`)       | `npm run run:tests -- api --env=staging --spec=tests/api/dsb/app-version` |
| `app_version` smoke (`prod`, `@prod`) | `npm run run:tests -- api --env=prod --spec=tests/api/dsb/app-version`    |

## Coverage Summary

- **`app-version.positive.api.spec.ts`**:
    - `[DSB-APPVER-001]` (`@prod`, `@mutating`, `@smoke`) Registers a synthetic `device_id` via `POST /v1/notifications/uids/` with `app_version: "2.5.0"`, updates the same `device_id` to `app_version: "2.6.0"` (confirming same record ID is updated), and checks that deleting the synthetic device record in `afterEach` returns HTTP 2xx.
