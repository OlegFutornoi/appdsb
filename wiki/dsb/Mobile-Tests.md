# Mobile iOS Tests — До Справи Бізнес (DSB)

> Auto-generated from `tests/mobile/dsb/specs/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Нативні UI-тести додатку До Справи Бізнес (`ua.com.dospravy.business.app`) на реальному iPhone (TestFlight).

## Зміст

- [`smoke`](#smoke)

---

<a id="smoke"></a>

## Mobile DSB (iOS) — Smoke (`tests/mobile/dsb/specs/smoke/`)

### Команди запуску

| Тест                          | Команда                                                                                 |
| :---------------------------- | :-------------------------------------------------------------------------------------- |
| Запуск TestFlight-додатку DSB | `npm run run:tests -- --env=dev --spec=tests/mobile/dsb/specs/smoke/app-launch.spec.ts` |
| Усі smoke-тести DSB           | `npm run test:dsb:smoke`                                                                |

### Що покриває

- **`app-launch.spec.ts`** (`[DSB-SMOKE-001]`): базовий запуск нативного iOS-додатку **До Справи Бізнес (DSB)** на реальному iPhone та перевірка рендеру UI-ієрархії.

---
