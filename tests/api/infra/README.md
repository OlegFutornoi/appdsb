# API — Infra (`tests/api/infra/`)

## Команди запуску

| Тест                                             | Команда                                                                                 |
| :----------------------------------------------- | :-------------------------------------------------------------------------------------- |
| Slot lease (ексклюзивність, stale, незалежність) | `npm run run:tests -- --env=dev --spec=tests/api/infra/slot-lease.positive.api.spec.ts` |
| Prod-safe smoke                                  | `npm run run:tests -- --env=prod --tag=@ds_api,@smoke`                                  |

## Що покриває

- **`slot-lease.positive.api.spec.ts`** (`[API-INFRA-001..003]`): `acquireSlotLease` — взаємне виключення, перехоплення «мертвих» lease, незалежність різних слотів. Не звертається до бекенду.
