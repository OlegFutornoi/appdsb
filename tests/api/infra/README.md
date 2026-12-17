# API — Infra (`tests/api/infra/`)

## Команди запуску

| Тест                                                                           | Команда                                                                                      |
| :----------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| Усі infra-тести (slot lease + guardrails + orchestrator v2 harness invariants) | `npm run test:infra`                                                                         |
| Slot lease (ексклюзивність, stale, незалежність)                               | `npm run run:tests -- --env=dev --spec=tests/api/infra/slot-lease.positive.api.spec.ts`      |
| Guardrails (Zod `{}`, захист Contractor 1, CLI fail-fast, AST audit)           | `npm run run:tests -- --env=dev --spec=tests/api/infra/guardrails.positive.api.spec.ts`      |
| Orchestrator v2 harness invariants (heuristic, mutation, telemetry, evals)     | `npm run run:tests -- --env=dev --spec=tests/api/infra/orchestrator-v2.positive.api.spec.ts` |
| Prod-safe smoke                                                                | `npm run run:tests -- --env=prod --tag=@ds_api,@smoke`                                       |

## Що покриває

- **`slot-lease.positive.api.spec.ts`** (`[API-INFRA-001..003]`): `acquireSlotLease` — взаємне виключення, перехоплення «мертвих» lease, незалежність різних слотів. Не звертається до бекенду.
- **`guardrails.positive.api.spec.ts`** (`[API-INFRA-004..007]`, `[API-INFRA-014..015]`): механічні тести-інваріанти — перевіряють, що всі критичні Zod-схеми відхиляють `{}`, `deleteByPhoneIfExists` блокує `DS_CONTRACTOR_PHONE` і короткі номери, CLI-скрипти падають на `prod`/одруках, `maskSensitive` чистить рядки й URL, `DjangoAdminApi` fail-closed на `prod` та зберігає trailing boolean-атрибути (`selected`/`disabled`/`checked`), а `scripts/audit-tests.mjs` реально ловить навмисно «підкручений» тест.
- **`orchestrator-v2.positive.api.spec.ts`** (`[API-INFRA-008..013]`): інваріанти enterprise-оркестратора v2 — евристичний вибір змінених тестів із `--repeat-each` та блокуванням `prod`, mutation-гейт Zod-схем (`100%` kill rate + виявлення ослабленої схеми), телеметрія `orchestrator-metrics` і пам'ять `orchestrator-memory` (Pass@1 + flake quarantine), `gc-hygiene`, офлайн-бенчмарк `eval:harness` та Python checkpoint/OTel trace/Evidence Bundle round-trip.
