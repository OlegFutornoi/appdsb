# Mobile iOS Tests — До Справи (DS)

> Auto-generated from `tests/mobile/ds/specs/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Нативні UI-тести додатку До Справи (`com.towork`) на реальному iPhone (TestFlight).

## Зміст

- [`auth`](#auth)
- [`registration`](#registration)
- [`smoke`](#smoke)

---

<a id="auth"></a>

## Mobile DS (iOS) — Auth (`tests/mobile/ds/specs/auth/`)

### Команди запуску

| Тест                                                | Команда                                                                                             |
| :-------------------------------------------------- | :-------------------------------------------------------------------------------------------------- |
| Позитивний (логін телефон + OTP + збереження сесії) | `npm run run:tests -- --env=dev --spec=tests/mobile/ds/specs/auth/phone-otp-login.positive.spec.ts` |
| Негативний (неповний номер телефону — 8 цифр)       | `npm run run:tests -- --env=dev --spec=tests/mobile/ds/specs/auth/phone-otp-login.negative.spec.ts` |
| Усі auth-тести DS                                   | `npm run run:tests -- --env=dev --tag=@ds,@auth`                                                    |

### Що покриває

- **`phone-otp-login.positive.spec.ts`** (`[DS-AUTH-001]`): вхід у додаток DS за телефоном та OTP, звірка профілю з бекендом і збереження сесії після перезапуску додатку.
- **`phone-otp-login.negative.spec.ts`** (`[DS-AUTH-002]`): блокування переходу на екран OTP при введенні неповного номера телефону.

---

<a id="registration"></a>

## Mobile DS (iOS) — Registration (`tests/mobile/ds/specs/registration/`)

### Команди запуску

| Тест                                                                | Команда                                                                                                             |
| :------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------ |
| Позитивний (UI-реєстрація Contractor 2 + перевірка в CRM + cleanup) | `npm run run:tests -- --env=dev --spec=tests/mobile/ds/specs/registration/contractor-registration.positive.spec.ts` |
| Негативний (порожній сабміт + захист від обходу при перезапуску)    | `npm run run:tests -- --env=dev --spec=tests/mobile/ds/specs/registration/contractor-registration.negative.spec.ts` |
| Усі registration-тести DS                                           | `npm run run:tests -- --env=dev --tag=@ds,@registration`                                                            |

### Що покриває

- **`contractor-registration.positive.spec.ts`** (`[DS-REG-001]`): повна реєстрація контрактора через нативний iOS UI (ПІБ, місто, динамічні спеціалізації), крос-перевірка створення в CRM API і чисте видалення.
- **`contractor-registration.negative.spec.ts`** (`[DS-REG-002]`): валідація всіх обов'язкових полів при порожньому сабміті та перевірка, що перезапуск додатку не дозволяє обійти екран реєстрації.

---

<a id="smoke"></a>

## Mobile DS (iOS) — Smoke (`tests/mobile/ds/specs/smoke/`)

### Команди запуску

| Тест                         | Команда                                                                                |
| :--------------------------- | :------------------------------------------------------------------------------------- |
| Запуск TestFlight-додатку DS | `npm run run:tests -- --env=dev --spec=tests/mobile/ds/specs/smoke/app-launch.spec.ts` |
| Усі smoke-тести DS           | `npm run test:ds:smoke`                                                                |

### Що покриває

- **`app-launch.spec.ts`** (`[DS-SMOKE-001]`): базовий запуск нативного iOS-додатку **До Справи (DS)** на реальному iPhone та перевірка рендеру UI-ієрархії.

---
