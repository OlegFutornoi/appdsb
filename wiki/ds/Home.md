# До Справи (DS) — QA Wiki

> Автогенерована документація автотестів екосистеми **До Справи (DS)**: Backend API, Cross-System E2E, Mobile iOS DS, CRM/HR Web. Щоб оновити після змін у тестах або `README.md`, виконайте `npm run wiki:sync`.

## Статистика покриття

- **Автотестів (DS):** 36
- **По доменах:** API: 30 | E2E: 1 | DS: 5
- **Загальний реєстр тест-кейсів:** [`docs/test-registry.md`](../../docs/test-registry.md)

## Розділи Wiki

| Розділ                                                                | Фічі                                                 | Опис                                                                                                            |
| :-------------------------------------------------------------------- | :--------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------- |
| [API Tests (Backend Contracts, Lifecycle & Security)](./API-Tests.md) | `auth`, `contractors`, `security`, `shift-lifecycle` | Швидкі headless API-тести на Playwright + Zod v4. Не потребують iPhone.                                         |
| [E2E Cross-System Tests (HR API + CRM API + DS iOS)](./E2E-Tests.md)  | `shift-lifecycle`                                    | Наскрізні інтеграційні сценарії, що поєднують API кабінетів HR/CRM із реальним iPhone (WDIO + Appium XCUITest). |
| [Mobile iOS Tests — До Справи (DS)](./Mobile-Tests.md)                | `auth`, `registration`, `smoke`                      | Нативні UI-тести додатку До Справи (`com.towork`) на реальному iPhone (TestFlight).                             |
| [Notifications & Push Baseline](./Notifications-Baseline.md)          | `shift-lifecycle`                                    | Еталон сповіщень HR/CRM та пушів основного флоу зміни                                                           |

## Основні команди запуску

| Задача                                                              | Команда                                                  |
| :------------------------------------------------------------------ | :------------------------------------------------------- |
| Запустити конкретний тест на `dev` (дані залишаються для перегляду) | `npm run run:tests -- --env=dev --spec=<path>`           |
| Запустити тест із автовидаленням контрактора й ордера               | `npm run run:tests -- --env=dev --cleanup --spec=<path>` |
| Запуск smoke-тестів (DS)                                            | `npm run test:ds:smoke`                                  |
| Оновити реєстр тестів та Wiki                                       | `npm run registry:sync && npm run wiki:sync`             |
| Відкрити Allure-звіт                                                | `npm run report:generate && npm run report:open`         |

## Централізовані таймінги тестів змін (`config/shiftTestConfig.ts`)

- `SHIFT_START_OFFSET_MINUTES` (дефолт `5`) — через скільки хвилин від поточного часу стартує зміна.
- `SHIFT_DURATION_HOURS` (дефолт `4`) — планова тривалість зміни.
- `SHIFT_DAYS_COUNT` (дефолт `1`) — кількість днів (сьогодні / багатоденні сценарії).
- `SHIFT_WORK_HOLD_SECONDS` (дефолт `15`) — скільки секунд контрактор перебуває на зміні перед завершенням.
- `CLEANUP_AFTER_TEST` (дефолт `false`; вмикається через `--cleanup`) — чи видаляти контрактора й ордер після тесту.
