# DSB App Update Push — Device `app_version` Contract & Django Admin (`#23382`)

> **Source of Truth:** Redmine [#23382](https://redmine.eco-n-tech.co.uk/issues/23382) (`[Back-end] Пуш-нотифікація про оновлення застосунку з переходом у App Store / Google Play`)
> **Branch:** `issues-23382`
> **Target Product & Layer:** DSB Backend API (`@dsb_api`) + DSB Django Admin verification
> **Evidence:** `evidence: N/A` (interactive QA run — 8/8 DSB `dev` tests, `verify`, `test:infra` 14/14, `test:mutation` 666/666, independent `qa-reviewer` audit)

## 1. Live `dev` Implementation Verification (2026-12-06)

Verified against `https://dev-business.dospravy.com.ua/api` and DSB Django Admin:

- **Implemented & deployed on `dev`**:
    - `GET /v1/notifications/uids/` returns paginated `{ count, next, previous, results: [{ id, user, device_id, device_type, app_version }] }`.
    - `POST /v1/notifications/uids/` accepts optional `app_version` (`CharField`, max length `255`, rejects null bytes `\u0000`), returns `201 Created` on new devices (`app_version: string | null`). Note: `device_id` is required; `device_type` accepts `'ios' | 'android'` and has a DRF default when omitted (`""`).
    - Re-registering an existing `device_id` **with** non-empty `app_version` (same user) returns `200 OK`, preserves `id` and `device_type`, and updates only `app_version`.
    - Re-registering an existing `device_id` **without** `app_version` (or `""` / `null` / `"   "`) returns `400 Bad Request` (`{"device_id":["Device already exists."]}`), preserving legacy client behavior.
    - `GET /v1/notifications/uids/{id}/` (`200`) and `DELETE /v1/notifications/uids/{id}/` (`204`) work for owner; `PATCH` and collection `DELETE` return `405`.
    - Django Admin `/notification/device/` displays the `app_version` column (`column-app_version`) and supports searching by `device_id`.
- **Out of automated HTTP scope (manual / server-side / mobile follow-up)**:
    - `python manage.py send_app_update_push --dry-run | --android <ver> | --ios <ver>` requires server shell access (no HTTP trigger endpoint).
    - Mobile tap handling (`target: "app_update"`, `params.store_url`) belongs to the mobile app task.

## 2. Test Architecture & File Plan

1. **Zod Schemas (`shared/api/common/schemas/notification.schema.ts`)**
    - `DEVICE_TYPES = ['ios', 'android'] as const`, `deviceUidSchema`, `deviceUidListResponseSchema`, and exported types `DeviceType`, `DeviceUid`, `DeviceUidListResponse`.
2. **API Client (`shared/api/common/notificationsApi.ts`)**
    - Typed methods on `NotificationsApi`: `listDeviceUidsPage`, `getDeviceUid`, `registerDeviceUid`, `deleteDeviceUid`, `probeDeviceUidsRaw` (`assertSchema` + `maskSensitive`).
3. **Django Admin Helper (`shared/api/common/djangoAdminApi.ts`)**
    - `listNotificationDevices(query, allowRelogin?)` querying `/notification/device/?q=<query>` to verify `column-app_version` and persisted `app_version` value.
4. **Positive API Spec (`tests/api/dsb/app-update-push/app-update-push.positive.api.spec.ts`)**
    - `[DSB-PUSH-001]` Register new `ios` and `android` devices with `app_version` (`201`), verify Zod contract + persistence in `GET` list & detail.
    - `[DSB-PUSH-002]` Re-register existing device with updated `app_version` and different `device_type` (`200`), verify only `app_version` updates while `id` and `device_type` remain unchanged, plus idempotent re-send of the same `app_version` (`200`).
    - `[DSB-PUSH-003]` Legacy device created without `app_version` (`201`, `app_version: null`) upgrades cleanly to non-null `app_version` (`200`), preserving `device_type`; boundary max-length `255` chars accepted (`200`) and verified via `GET`.
    - `[DSB-PUSH-004]` Verify `app_version` column and persisted value in DSB Django Admin `/notification/device/`.
5. **Negative, BVA & Security Spec (`tests/api/dsb/app-update-push/app-update-push.negative.api.spec.ts`)**
    - `[DSB-PUSH-005]` Backward-compatibility: re-registering existing `device_id` without `app_version`, with `""`, `null`, or `"   "` returns `400` (`device_id: ["Device already exists."]`) without mutating stored `app_version`.
    - `[DSB-PUSH-006]` BVA & validation: `app_version` length `256` (`400`), missing/empty/null `device_id` (`400`), object type-confusion on `app_version` (`400`), invalid `device_type` (`"web"`, `"windows_phone"` → `400`), unsupported `PATCH` / collection `DELETE` (`405`), non-existent UUID (`404`), and post-rejection persistence check.
    - `[DSB-PUSH-007]` OWASP AuthN, Mass Assignment & Fuzzing: unauthenticated `GET`/`POST`/`DELETE` + malformed Bearer JWT (`401`), mass assignment of `user` ignored (validated via `deviceUidSchema`), fuzzing `device_type` and `app_version` (oversized 2048 chars & null byte `\u0000`) returns `400/422` without info leaks.
    - `[DSB-PUSH-008]` OWASP BOLA/IDOR: Contractor 2 cannot `GET` (`404`), `DELETE` (`404`), or overwrite (`400`) Contractor 1's device.
6. **Feature README & Registry/Wiki Sync**
    - `tests/api/dsb/app-update-push/README.md` + `registry:sync`, `wiki:sync`, `repo:map`.

## 3. Execution Checklist

- [x] Fetch Redmine #23382 and verify live `dev` backend + Django Admin behavior
- [x] Create git branch `issues-23382` and write plan in `plans/active/`
- [x] Extend `notification.schema.ts`, `notificationsApi.ts`, and `djangoAdminApi.ts`
- [x] Write positive & negative/security specs + `README.md` in `tests/api/dsb/app-update-push/`
- [x] Run live DSB API specs on `TEST_ENV=dev` and confirm 100% pass with zero leftover devices
- [x] Run `format`, `registry:sync`, `wiki:sync`, `repo:map`, `verify`, `test:infra`, `test:mutation`
- [x] Run independent `qa-reviewer` audit and fix all review findings (`app_version` fuzzing, post-rejection persistence check, `assertSchema` on mass-assignment, `assertNoServerInfoLeak` on `401`/BOLA + malformed JWT, 255-char GET check, plan sync)
