# До Справи (DS) — QA Wiki

> Автогенерована документація автотестів екосистеми **До Справи (DS)**: Backend API, Cross-System E2E, Mobile iOS DS, CRM/HR Web. Щоб оновити після змін у тестах або `README.md`, виконайте `npm run wiki:sync`.

## Статистика покриття

- **Автотестів (DS):** 388
- **По доменах:** DS API: 246 | DS E2E: 18 | DS: 41 | DS CRM Web: 43 | DS HR Web: 24 | Infra: 16
- **Загальний реєстр тест-кейсів:** [`docs/test-registry.md`](../../docs/test-registry.md)

## Розділи Wiki

| Розділ | Фічі | Опис |
| :--- | :--- | :--- |
| [API Tests — До Справи (DS)](./API-Tests.md) | `analytics`, `auth`, `contractor-security-checks`, `contractors`, `crm-invites`, `crm-logic-v22`, `crm-shift-queue`, `feed-calendar`, `feed-filters`, `feed-ranking`, `manual-security-check`, `order-cancel-guard`, `order-clone`, `order-deeplink`, `order-invite-push`, `order-lunch`, `order-search`, `order-shift-calendar`, `order-shift-rates`, `security`, `security-check`, `shift-lifecycle`, `shift-queue`, `shift-withdraw` | Швидкі headless API-тести DS на Playwright + Zod v4. Не потребують iPhone. |
| [E2E Cross-System Tests — До Справи (DS)](./E2E-Tests.md) | `analytics`, `app-rating`, `milestone-push`, `order-cancel-guard`, `shift-lifecycle` | Наскрізні інтеграційні сценарії DS, що поєднують API кабінетів HR/CRM із реальним iPhone (WDIO + Appium XCUITest). |
| [Mobile iOS Tests — До Справи (DS)](./Mobile-Tests.md) | `auth`, `crm-invites`, `feed-calendar`, `feed-chips`, `order-shift-calendar`, `registration`, `shift-queue`, `smoke` | Нативні UI-тести додатку До Справи (`com.towork`) на реальному iPhone (TestFlight). |
| [Web Tests — DS CRM Cabinet](./Web-CRM-Tests.md) | `company-security`, `contractor-security-checks`, `manual-security-check`, `order-cancel-guard`, `order-clone`, `order-deeplink`, `order-lunch`, `order-search`, `order-shift-rates`, `shift-queue`, `withdrawn-apply-requests` | Playwright Web UI тести DS CRM-кабінету менеджера / агента. |
| [Web Tests — DS HR Cabinet](./Web-HR-Tests.md) | `order-address-tab`, `order-cancel-guard`, `order-criteria`, `order-lunch`, `order-security`, `order-shift-rates` | Playwright Web UI тести DS HR / Бізнес-порталу. |
| [Notifications & Push Baseline](./Notifications-Baseline.md) | `shift-lifecycle` | Еталон сповіщень HR/CRM та пушів основного флоу зміни |

## Основні команди запуску

| Задача | Команда |
| :--- | :--- |
| Запустити конкретний тест на `dev` (дані залишаються для перегляду) | `npm run run:tests -- --env=dev --spec=<path>` |
| Запустити тест із автовидаленням контрактора й ордера | `npm run run:tests -- --env=dev --cleanup --spec=<path>` |
| Запуск smoke-тестів (DS) | `npm run test:ds:smoke` |
| Оновити реєстр тестів та Wiki | `npm run registry:sync && npm run wiki:sync` |
| Відкрити Allure-звіт | `npm run report:generate && npm run report:open` |

## Централізовані таймінги тестів змін (`config/shiftTestConfig.ts`)

- `SHIFT_START_OFFSET_MINUTES` (дефолт `5`) — через скільки хвилин від поточного часу стартує зміна.
- `SHIFT_DURATION_HOURS` (дефолт `4`) — планова тривалість зміни.
- `SHIFT_DAYS_COUNT` (дефолт `1`) — кількість днів (сьогодні / багатоденні сценарії).
- `SHIFT_WORK_HOLD_SECONDS` (дефолт `15`) — скільки секунд контрактор перебуває на зміні перед завершенням.
- `CLEANUP_AFTER_TEST` (дефолт `false`; вмикається через `--cleanup`) — чи видаляти контрактора й ордер після тесту.
