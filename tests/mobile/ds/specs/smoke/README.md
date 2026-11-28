# Mobile DS (iOS) — Smoke (`tests/mobile/ds/specs/smoke/`)

## Команди запуску

| Тест                         | Команда                                                                                |
| :--------------------------- | :------------------------------------------------------------------------------------- |
| Запуск TestFlight-додатку DS | `npm run run:tests -- --env=dev --spec=tests/mobile/ds/specs/smoke/app-launch.spec.ts` |
| Усі smoke-тести DS           | `npm run test:ds:smoke`                                                                |

## Що покриває

- **`app-launch.spec.ts`** (`[DS-SMOKE-001]`): базовий запуск нативного iOS-додатку **До Справи (DS)** на реальному iPhone та перевірка рендеру UI-ієрархії.
