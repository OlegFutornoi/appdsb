# API — Auth (`tests/api/ds/auth/`)

## Команди запуску

| Тест                                                  | Команда                                                                                 |
| :---------------------------------------------------- | :-------------------------------------------------------------------------------------- |
| Позитивний (логін CRM + Zod-контракт ордерів)         | `npm run run:tests -- --env=dev --spec=tests/api/ds/auth/crm-auth.positive.api.spec.ts` |
| Негативний (невалідні креentials / malformed payload) | `npm run run:tests -- --env=dev --spec=tests/api/ds/auth/crm-auth.negative.api.spec.ts` |
| Усі auth API-тести                                    | `npm run run:tests -- --env=dev --tag=@ds_crm_api,@auth`                                |
| Prod-safe smoke                                       | `npm run run:tests -- --env=prod --tag=@ds_crm_api,@smoke`                              |

## Що покриває

- **`crm-auth.positive.api.spec.ts`** (`[API-AUTH-001]`): авторизація CRM-агента через `POST /v1/users/login/` та отримання списку ордерів із суворою Zod-валідацією.
- **`crm-auth.negative.api.spec.ts`** (`[API-AUTH-002]`, `[API-AUTH-003]`): відхилення невалідних креденшалів (`400/401`), порожніх і некоректних JSON-пейлоадів.
