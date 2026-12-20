# #23382 — DSB Пуш про оновлення застосунку та `app_version` (API + Admin + iOS)

> **Source of Truth:** Redmine [#23382](https://redmine.eco-n-tech.co.uk/issues/23382) + companion [#23667](https://redmine.eco-n-tech.co.uk/issues/23667)
> **Branch:** `task-23382`
> **Plan Mode:** `FULL`
> **Plan Status:** `READY`
> **Evidence:** `evidence: N/A` (interactive QA run — DSB API + Django Admin 8/8 on `dev` & `staging`, DSB iOS `1.1.0 (48)` 2/2 on `staging`, `verify` & `test:infra` 16/16 pass)

## 1. Requirements Checklist

| Status | Requirement (Source)                                                                                                                                                                                                                                                                          | Dataset ID(s)          | Coverage / Test ID(s)                          |
| :----- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------- | :--------------------------------------------- |
| - [x]  | **R1 — Реєстрація з `app_version` (`#23382` #125159, `#23667`):** `POST /v1/notifications/uids/` для нового `device_id` (`ios`/`android`) → `201`, зберігає `app_version`, віддає в `GET` list/detail.                                                                                        | `D1`, `D2`             | `DSB-PUSH-001`                                 |
| - [x]  | **R2 — Оновлення лише `app_version` (`#23382` #125211):** Повторний `POST` того ж юзера з непорожнім `app_version` → `200`, зберігає `id` і `device_type` (не перезаписує), підтримує ідемпотентний повтор, апгрейд з `null` та `255` символів.                                               | `D1`, `D2`, `D3`       | `DSB-PUSH-002`, `DSB-PUSH-003`                 |
| - [x]  | **R3 — Зворотна сумісність (`#23382` #125211):** Повторний `POST` без `app_version` або з `null`/`""`/`"   "` → `400` (`Device already exists.`), збережена `app_version` не змінюється.                                                                                                      | `D1`, `D2`             | `DSB-PUSH-005`                                 |
| - [x]  | **R4 — BVA та OWASP API Security (`#23382`):** `256` chars / невалідні `device_id`, `device_type`, type-confusion → `400`; `PATCH`/collection `DELETE` → `405`; nil UUID → `404`; без Auth/битий JWT → `401`; BOPLA `user` ігнорується; BOLA → `404`/`400`; fuzz (`2048`, `\u0000`) без leak. | `D1`, `D2`, `D4`, `D5` | `DSB-PUSH-006`, `DSB-PUSH-007`, `DSB-PUSH-008` |
| - [x]  | **R5 — Django Admin `app_version` (`#23382` #125159):** У `/notification/device/?q=<device_id>` є `column-app_version` зі збереженим значенням.                                                                                                                                               | `D1`, `D2`, `D6`       | `DSB-PUSH-004`                                 |
| - [x]  | **R6 — Mobile iOS: `app_version` при вході та перезапуску (`#23382` #126466):** Вхід створює `ios`-запис із непорожнім `app_version`; після API-підміни версії та `relaunchApp` застосунок повертає реальну версію збірки.                                                                    | `D1`, `D7`             | `DSB-PUSH-009`                                 |
| - [x]  | **R7 — Mobile iOS: 1 запис при вході + видалення при виході (`#23382` #126466):** Вхід створює рівно 1 запис пристрою (фікс дублікату), вихід видаляє його з `GET /v1/notifications/uids/`.                                                                                                   | `D1`, `D7`             | `DSB-PUSH-010`                                 |

> **Manual-only scope (поза автоматичним API/iOS runner):** CLI-розсилка `python manage.py send_app_update_push --dry-run | --android <ver> | --ios <ver>` (без HTTP-тригера) та ручний тап на пуш `app_update` через Firebase Console / Android (немає FCM Server Key та Android-пристрою).

## 2. Dataset & Setup

### Dataset Discovery Analysis

- **Actors & Roles:** Actor A (`DSB_CONTRACTOR_1`, OTP JWT), Actor B (`DSB_CONTRACTOR_2`, BOLA/IDOR), Anonymous / invalid JWT (`API2:2023`), DSB Django Admin staff (`DSB_DJANGO_ADMIN_*`).
- **Entity Graph & Conditions:** Inclusion — унікальні per-test пристрої `ios`/`android` (`aqtest-push-<testId>`) + реальний iPhone DSB; Decoy/Exclusion — legacy-пристрій з `app_version: null`, пристрій Actor B, nil UUID; Boundary — `255` (valid) vs `256` / `2048` / `\u0000` / `""` / `"   "` / `null`.
- **Isolation & Reuse Strategy:** Кожен `@mutating` тест генерує унікальний `device_id` і чистить його в `afterEach` через `CleanupRegistry` (включно з safety-net у негативних тестах). У iOS-тестах знімається baseline UID-ів через API до UI-дій, а стан авторизації відновлюється ідемпотентно в `beforeEach`.

### Required Dataset Matrix

| Dataset ID | Actors / Entities                     | Exact States, Attributes & Conditions                                              | Covers Req(s) | Creation Method                       | Teardown / Cleanup           |
| :--------- | :------------------------------------ | :--------------------------------------------------------------------------------- | :------------ | :------------------------------------ | :--------------------------- |
| `D1`       | Actor A (`DSB_CONTRACTOR_1`)          | Авторизований виконавець DSB (OTP JWT)                                             | `R1`–`R7`     | `ToworkAuthApi`                       | Stateless JWT                |
| `D2`       | Synthetic Devices (`ios`+`android`)   | Унікальні `device_id`, `app_version: "1.1.0"` → `"2.6.0"`                          | `R1`–`R5`     | `NotificationsApi`                    | `CleanupRegistry`            |
| `D3`       | Legacy & Boundary Devices             | `D3a`: без `app_version` (`null`) → `"1.1.0"`; `D3b`: `255`-char                   | `R2`          | `NotificationsApi`                    | `CleanupRegistry`            |
| `D4`       | Negative / BVA / Fuzz Catalog         | `256`-char, `""`, `"   "`, `null`, object, invalid `device_type`, `2048`, `\u0000` | `R3`, `R4`    | `appUpdatePushCases.ts`               | Safety-net `CleanupRegistry` |
| `D5`       | Actor B (`DSB_CONTRACTOR_2`) + Unauth | JWT Actor B + без токена / битий JWT                                               | `R4`          | `ToworkAuthApi`                       | Stateless JWT                |
| `D6`       | DSB Django Admin Session              | Cookie-сесія `/notification/device/`                                               | `R5`          | `DjangoAdminApi('dsb')`               | Read-only                    |
| `D7`       | Real iPhone + DSB iOS App             | `ua.com.dospravy.business.app` (`dev` >= 1.1.0) для Actor A                        | `R6`, `R7`    | `DsbLoginScreen` + `DsbProfileScreen` | Відновлення сесії            |

### Execution Sequence (3-Stage Pipeline)

1. **Stage A — Dataset & Factories:** Zod-схеми (`deviceUidSchema`), методи `NotificationsApi`, `DjangoAdminApi.listNotificationDevices`, каталог `appUpdatePushCases.ts`, `DsbProfileScreen.ts` (після live `npm run dump:dsb`).
2. **Stage B — API-Level Initial Setup:** Отримати JWT `D1`/`D5`, засідати `D2`/`D3` із `CleanupRegistry`; для iOS зняти baseline `GET /v1/notifications/uids/` до UI-дій.
3. **Stage C — Test Execution & Verification:** Пілот `DSB-PUSH-001` на `dev` → повний API-набір (`DSB-PUSH-001..008`) → iOS-набір (`DSB-PUSH-009..010`) → `registry:sync`, `wiki:sync`, `repo:map`, `verify`, `test:infra`.

## 3. Implementation Plan

### Goals

- Покрити повний контракт `POST/GET/DELETE /v1/notifications/uids/` (`app_version`, legacy 400, BVA, OWASP AuthN/BOPLA/BOLA/Fuzz) та Django Admin `/notification/device/`.
- Покрити iOS DSB на реальному iPhone: синхронізація `app_version` при вході/перезапуску, відсутність дублювання запису пристрою та видалення при виході.

### Non-Goals

- Без автоматизації серверної CLI `send_app_update_push` (немає HTTP-тригера/shell-доступу).
- Без Firebase Console push-тригера та Android (немає FCM Server Key і Android runner).
- Не змінюємо існуючий `@prod` smoke `tests/api/dsb/app-version/app-version.positive.api.spec.ts` та не чіпаємо `#23671`.

### Verified Facts (Evidence Ledger)

| Fact / Contract                                                                                                   | Verification Source / Command           | Status     |
| :---------------------------------------------------------------------------------------------------------------- | :-------------------------------------- | :--------- |
| DSB `/v1/notifications/uids/` має `app_version: string \| null` (`maxLength: 255`), `device_type: android \| ios` | `npm run api:lookup -- notifications`   | `VERIFIED` |
| `notification.schema.ts`, `notificationsApi.ts`, `djangoAdminApi.ts` існують на `main`                            | `read_file` + `docs/repo-map.md`        | `VERIFIED` |
| ID `DSB-PUSH-001..010` вільні в реєстрі; на `main` є лише smoke у `tests/api/dsb/app-version/`                    | `grep` по `docs/test-registry.json`     | `VERIFIED` |
| Гілка `issues-23382` (`0ddbc18`, не змержена) містить перевірений на `dev` прототип API+Admin тестів              | `git show issues-23382:...`             | `VERIFIED` |
| У `config/env.ts` немає FCM/Firebase змінних; `DsbProfileScreen.ts` ще не створений                               | `grep` + `ls tests/mobile/dsb/screens/` | `VERIFIED` |
| На `prod` бекенд ще без `app_version` (`#126466`) → нові `@mutating` тести без тегу `@prod`                       | Redmine `#23382` `#126466`              | `VERIFIED` |

### Open Questions & Blockers

| Q-ID  | Unknown                                                                                              | Impacts (R / TC)                 | Where to Verify         | Blocker |
| :---- | :--------------------------------------------------------------------------------------------------- | :------------------------------- | :---------------------- | :------ |
| `Q-1` | Розбіжність заголовка пуша: `#23382` має емодзі `🚀`, `#23667` — без емодзі.                         | Manual push                      | PM / Dev                | `no`    |
| `Q-2` | Актуальна `dev`-збірка DSB iOS (>= 1.1.0) на iPhone та точні XCUITest-селектори «Профіль» / «Вийти». | `R6`, `R7` (`DSB-PUSH-009..010`) | Live `npm run dump:dsb` | `no`    |

### Architectural Trade-offs

- **Option A (Chosen):** Типізовані методи в `NotificationsApi` + `DjangoAdminApi` + `deviceUidSchema` + окремий каталог кейсів `shared/helpers/appUpdatePushCases.ts` (`SPEC_TESTS_ONLY`) + окремі API (`tests/api/dsb/app-update-push/`) і Mobile iOS (`tests/mobile/dsb/specs/app-update-push/`) спеки.
- **Option B (Rejected):** Додавати всі кейси через raw `fetch` у `tests/api/dsb/app-version/app-version.positive.api.spec.ts` — змішує `@prod` smoke з `dev` regression і порушує `AP-018`.
- **10x Change-Cost & Negative Constraints:** Новий BVA/fuzz-кейс = 1 запис у `appUpdatePushCases.ts`; НЕ хардкодити масиви кейсів або raw `fetch` у `*.spec.ts`, НЕ використовувати XPath на iOS.

### Implementation Tasks

#### T1 (Stage A): Schemas, API Client, Django Admin Helper & BVA Catalog `[parallel]`

- **Files:**
    - Modify: `shared/api/common/schemas/notification.schema.ts`
    - Modify: `shared/api/common/notificationsApi.ts`
    - Modify: `shared/api/common/djangoAdminApi.ts`
    - Create: `shared/helpers/appUpdatePushCases.ts`
- [x] Додати `DEVICE_TYPES`, `deviceUidSchema`, `deviceUidListResponseSchema` у `notification.schema.ts`.
- [x] Додати `listDeviceUidsPage`, `getDeviceUid`, `registerDeviceUid`, `deleteDeviceUid`, `probeDeviceUidsRaw` у `NotificationsApi`.
- [x] Додати `listNotificationDevices(query, allowRelogin?)` у `DjangoAdminApi` (`/notification/device/`).
- [x] Створити `shared/helpers/appUpdatePushCases.ts` із BVA/legacy/fuzz кейсами та перевірити: `npm run typecheck`.

#### T2 (Stage A): DSB iOS Profile Screen Object `[parallel]`

- **Files:**
    - Create: `tests/mobile/dsb/screens/DsbProfileScreen.ts`
    - Modify: `tests/mobile/dsb/screens/DsbHomeScreen.ts`
- [x] Зняти live-дамп DSB iOS (`npm run dump:dsb`) для вкладки «Профіль» і кнопки «Вийти».
- [x] Додати `openProfileTab()` у `DsbHomeScreen.ts`, реалізувати `DsbProfileScreen.ts` (`logout()`) і перевірити: `npm run typecheck`.

#### T3 (Stage B + C — Pilot & API Suite): Positive, Negative & OWASP API Specs `[depends: T1]`

- **Files:**
    - Create: `tests/api/dsb/app-update-push/app-update-push.positive.api.spec.ts`
    - Create: `tests/api/dsb/app-update-push/app-update-push.negative.api.spec.ts`
    - Create: `tests/api/dsb/app-update-push/README.md`
- **Test IDs:** `DSB-PUSH-001`..`DSB-PUSH-008`
- [x] Реалізувати `DSB-PUSH-001..004` (з URL `#23382` у `test.describe` та `CleanupRegistry`), прогнати пілот `DSB-PUSH-001` на `dev`.
- [x] Реалізувати `DSB-PUSH-005..008` (safety-net cleanup, `assertNoServerInfoLeak`, post-rejection check) + `README.md`.
- [x] Verify via: `npm run run:tests -- api --env=dev --spec=tests/api/dsb/app-update-push`

#### T4 (Stage B + C — Mobile iOS DSB): `app_version` Sync & Device Lifecycle `[depends: T1, T2]`

- **Files:**
    - Create: `tests/mobile/dsb/specs/app-update-push/app-update-push.positive.spec.ts`
    - Create: `tests/mobile/dsb/specs/app-update-push/README.md`
- **Test IDs:** `DSB-PUSH-009`, `DSB-PUSH-010`
- [x] Реалізувати `DSB-PUSH-009` (login → `pollUntil` `ios`+`app_version` → API-маркер → `relaunchApp` → відновлення реальної версії) та `DSB-PUSH-010` (login створює рівно 1 запис → `logout()` видаляє його).
- [x] Додати `README.md` та перевірити: `npm run run:tests -- dsb --env=staging --spec=tests/mobile/dsb/specs/app-update-push/app-update-push.positive.spec.ts`

#### T5 (Stage C — Docs & Static Gates): Sync & Verify `[depends: T3, T4]`

- **Files:**
    - Modify: `docs/test-registry.json`
    - Modify: `docs/test-registry.md`
    - Modify: `docs/repo-map.md`
- [x] Запустити `npm run registry:sync && npm run wiki:sync && npm run repo:map && npm run verify && npm run test:infra`.

### Review Focus (Top Failure Modes)

1. Перезапис `device_type` при повторному `POST` з іншою платформою (`DSB-PUSH-002`).
2. Злам legacy-клієнтів без `app_version` або мутація версії при `400` (`DSB-PUSH-005`).
3. Невидалені синтетичні `device_id` після негативних/BOLA-тестів (`CleanupRegistry` safety-net).
4. Гонка iOS → Backend при запуску/виході (тільки `pollUntil()` + baseline diff, без пауз).
5. Тегування `@prod` до викатки `app_version` на production (`#126466`).

## 4. Test List

| ID             | File                                   | Tags                                                                 | Dataset          | Scenario & Assertions                                                                                                                    | Cleanup           |
| :------------- | :------------------------------------- | :------------------------------------------------------------------- | :--------------- | :--------------------------------------------------------------------------------------------------------------------------------------- | :---------------- |
| `DSB-PUSH-001` | `app-update-push.positive.api.spec.ts` | `@dsb_api` `@mutating` `@smoke` `@positive` `@auth`                  | `D1`, `D2`       | `POST` нових `ios`/`android` з `app_version` → `201`, `deviceUidSchema`, збіг у `GET` list & detail.                                     | `CleanupRegistry` |
| `DSB-PUSH-002` | `app-update-push.positive.api.spec.ts` | `@dsb_api` `@mutating` `@regression` `@positive` `@auth`             | `D1`, `D2`       | Повторний `POST` з новим `app_version` і чужим `device_type` → `200`, `id` і `device_type` незмінні; ідемпотентний повтор → `200`.       | `CleanupRegistry` |
| `DSB-PUSH-003` | `app-update-push.positive.api.spec.ts` | `@dsb_api` `@mutating` `@regression` `@positive` `@boundary` `@auth` | `D1`, `D3`       | Legacy (`app_version: null`, `201`) → апгрейд до `"1.1.0"` (`200`); `255`-char `app_version` → `200` + `GET` check.                      | `CleanupRegistry` |
| `DSB-PUSH-004` | `app-update-push.positive.api.spec.ts` | `@dsb_api` `@mutating` `@regression` `@positive` `@auth`             | `D1`, `D2`, `D6` | Django Admin `/notification/device/?q=<device_id>` → колонка `column-app_version` дорівнює збереженій версії.                            | `CleanupRegistry` |
| `DSB-PUSH-005` | `app-update-push.negative.api.spec.ts` | `@dsb_api` `@mutating` `@regression` `@negative` `@auth`             | `D1`, `D2`, `D4` | Повторний `POST` без `app_version` / `""` / `null` / `"   "` → `400` (`Device already exists.`), `GET` незмінний.                        | `CleanupRegistry` |
| `DSB-PUSH-006` | `app-update-push.negative.api.spec.ts` | `@dsb_api` `@mutating` `@regression` `@negative` `@boundary` `@auth` | `D1`, `D2`, `D4` | `256`-char, empty/null `device_id`, object, invalid `device_type` → `400`; `PATCH`/col `DELETE` → `405`; nil UUID → `404`.               | `CleanupRegistry` |
| `DSB-PUSH-007` | `app-update-push.negative.api.spec.ts` | `@dsb_api` `@mutating` `@regression` `@security` `@auth`             | `D1`, `D4`, `D5` | No auth / bad JWT → `401`; BOPLA `user` ігнорується; fuzz (`2048`, `\u0000`) → `400`/`422`, zero server info leak.                       | `CleanupRegistry` |
| `DSB-PUSH-008` | `app-update-push.negative.api.spec.ts` | `@dsb_api` `@mutating` `@regression` `@security` `@auth`             | `D1`, `D2`, `D5` | BOLA: Actor B → `404` на `GET`/`DELETE` і `400` на `POST` пристрою Actor A; пристрій Actor A незмінний.                                  | `CleanupRegistry` |
| `DSB-PUSH-009` | `app-update-push.positive.spec.ts`     | `@dsb` `@mutating` `@regression` `@positive` `@auth`                 | `D1`, `D7`       | iOS (why Mobile: нативний launch hook): вхід → `pollUntil` `ios`+`app_version` → API-маркер → `relaunchApp` → відновлення версії збірки. | Restore session   |
| `DSB-PUSH-010` | `app-update-push.positive.spec.ts`     | `@dsb` `@mutating` `@regression` `@positive` `@auth`                 | `D1`, `D7`       | iOS (why Mobile: фікс дублікатів + logout): вхід → рівно 1 новий запис пристрою → `logout()` → `pollUntil` видалення запису.             | Re-login          |

## Findings & Discovered Weak Spots

- Заголовок пуша в `#23382` містить `🚀`, у `#23667` — без `🚀`.
- На `prod` бекенд ще без `app_version` (`#126466`) — потрібен деплой BE до релізу Mobile `1.1.0`.
- `staging` + `dev`: API + Django Admin (`8/8`) та DSB iOS `1.1.0 (48)` (`2/2`) пройшли `PASS`; `verify` і `test:infra` (`16/16`) — `PASS`.
