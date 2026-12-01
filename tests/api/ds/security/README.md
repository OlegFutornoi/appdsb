# API — OWASP Security (`tests/api/ds/security/`)

## Команди запуску

| Тест                                              | Команда                                                                                                  |
| :------------------------------------------------ | :------------------------------------------------------------------------------------------------------- |
| Безпека авторизації (401, BFLA, SQLi/XSS fuzzing) | `npm run run:tests -- --env=dev --spec=tests/api/ds/security/auth-security.negative.api.spec.ts`         |
| Безпека реєстрації (OTP bypass, BFLA, fuzzing)    | `npm run run:tests -- --env=dev --spec=tests/api/ds/security/registration-security.negative.api.spec.ts` |
| Усі security-тести                                | `npm run test:api:security`                                                                              |

## Що покриває

- **`auth-security.negative.api.spec.ts`** (`[API-SEC-001]`..`[API-SEC-003]`): блокування анонімного доступу (`401`), BFLA (JWT контрактора не має доступу до CRM), стійкість login/OTP до SQLi/XSS/oversized без `500` і витоку stack trace.
- **`registration-security.negative.api.spec.ts`** (`[API-SEC-004]`..`[API-SEC-006]`): перевірка неможливості обходу OTP при реєстрації, BFLA на CRM-ендпойнтах контракторів, fuzzing-стійкість.
