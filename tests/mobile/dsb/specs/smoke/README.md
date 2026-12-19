# Mobile DSB (iOS) — Smoke (`tests/mobile/dsb/specs/smoke/`)

## Команди запуску

| Тест                                   | Команда                                                                                                                         |
| :------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------ |
| Запуск TestFlight-додатку DSB          | `npm run run:tests -- --env=dev --spec=tests/mobile/dsb/specs/smoke/app-launch.spec.ts`                                         |
| Кабінет виконавця (тестовий профіль 1) | `TEST_ENV=dev npx wdio run ./config/wdio.dsb.conf.ts --spec ./tests/mobile/dsb/specs/smoke/contractor-cabinet.positive.spec.ts` |
| Усі smoke-тести DSB                    | `npm run test:dsb:smoke`                                                                                                        |

## Що покриває

- **`app-launch.spec.ts`** (`[DSB-SMOKE-001]`): базовий запуск нативного iOS-додатку **До Справи Бізнес (DSB)** на реальному iPhone та перевірка рендеру UI-ієрархії.
- **`contractor-cabinet.positive.spec.ts`** (`[DSB-SMOKE-002]`): використовує наявний сеанс або входить через OTP тестового виконавця №1. Перевіряє вкладки завдань до та після холодного запуску, повертається в пошук і залишає сеанс відкритим. Не створює замовлень і не змінює запрошень. Запускати на тестовому iPhone зі збіркою для вибраного середовища.
