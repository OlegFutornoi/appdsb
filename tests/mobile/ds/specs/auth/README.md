# Mobile DS (iOS) — Auth (`tests/mobile/ds/specs/auth/`)

## Команди запуску

| Тест                                                | Команда                                                                                             |
| :-------------------------------------------------- | :-------------------------------------------------------------------------------------------------- |
| Позитивний (логін телефон + OTP + збереження сесії) | `npm run run:tests -- --env=dev --spec=tests/mobile/ds/specs/auth/phone-otp-login.positive.spec.ts` |
| Негативний (неповний номер телефону — 8 цифр)       | `npm run run:tests -- --env=dev --spec=tests/mobile/ds/specs/auth/phone-otp-login.negative.spec.ts` |
| Усі auth-тести DS                                   | `npm run run:tests -- --env=dev --tag=@ds,@auth`                                                    |

## Що покриває

- **`phone-otp-login.positive.spec.ts`** (`[DS-AUTH-001]`): вхід у додаток DS за телефоном та OTP, звірка профілю з бекендом і збереження сесії після перезапуску додатку.
- **`phone-otp-login.negative.spec.ts`** (`[DS-AUTH-002]`): блокування переходу на екран OTP при введенні неповного номера телефону.
