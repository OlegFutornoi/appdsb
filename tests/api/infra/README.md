# API — Infra (`tests/api/infra/`)

## Команди запуску

| Тест                                                                 | Команда                                                                                 |
| :------------------------------------------------------------------- | :-------------------------------------------------------------------------------------- |
| Усі infra-тести (slot lease + zero-trust guardrails)                 | `npm run test:infra`                                                                    |
| Slot lease (ексклюзивність, stale, незалежність)                     | `npm run run:tests -- --env=dev --spec=tests/api/infra/slot-lease.positive.api.spec.ts` |
| Guardrails (Zod `{}`, захист Contractor 1, CLI fail-fast, AST audit) | `npm run run:tests -- --env=dev --spec=tests/api/infra/guardrails.positive.api.spec.ts` |
| Prod-safe smoke                                                      | `npm run run:tests -- --env=prod --tag=@ds_api,@smoke`                                  |

## Що покриває

- **`slot-lease.positive.api.spec.ts`** (`[API-INFRA-001..003]`): `acquireSlotLease` — взаємне виключення, перехоплення «мертвих» lease, незалежність різних слотів. Не звертається до бекенду.
- **`guardrails.positive.api.spec.ts`** (`[API-INFRA-004..007]`): механічні тести-інваріанти — перевіряють, що всі критичні Zod-схеми відхиляють `{}`, `deleteByPhoneIfExists` блокує `DS_CONTRACTOR_PHONE` і короткі номери, CLI-скрипти падають на `prod`/одруках, `maskSensitive` чистить рядки й URL, а `scripts/audit-tests.mjs` реально ловить навмисно «підкручений» тест.
