# До Справи Бізнес (DSB) — QA Wiki

> Автогенерована документація автотестів екосистеми **До Справи Бізнес (DSB)**: Backend API, CRM Web та Mobile iOS DSB (`ua.com.dospravy.business.app`). Щоб оновити після змін у тестах або `README.md`, виконайте `npm run wiki:sync`.

## Статистика покриття

- **Автотестів (DSB):** 216
- **По доменах:** DSB: 26 | DSB API: 144 | DSB CRM Web: 42 | DSB HR Web: 4
- **Загальний реєстр тест-кейсів:** [`docs/test-registry.md`](../../docs/test-registry.md)

## Розділи Wiki

| Розділ | Фічі | Опис |
| :--- | :--- | :--- |
| [API Tests — До Справи Бізнес (DSB)](./API-Tests.md) | `app-update-push`, `app-version`, `billing`, `crm-invites`, `dashboard`, `demo-tenant`, `onboarding`, `order-card`, `promo-campaigns`, `shift-control`, `shift-lifecycle` | Headless API-тести для DSB (зміни магазинів, Partner ECC, дашборд, білінг та рахунки). |
| [Web Tests — DSB CRM Cabinet](./Web-CRM-Tests.md) | `billing`, `dashboard`, `promo-campaigns`, `shift-control` | Playwright Web UI тести DSB CRM-кабінету (оплати та рахунки, дашборд). |
| [Web Tests — DSB HR Cabinet](./Web-HR-Tests.md) | `onboarding-checklist` | Playwright Web UI тести DSB HR / Бізнес-порталу. |
| [Mobile iOS Tests — До Справи Бізнес (DSB)](./Mobile-Tests.md) | `app-update-push`, `crm-invites`, `order-card`, `promo-badges`, `smoke` | Нативні UI-тести додатку До Справи Бізнес (`ua.com.dospravy.business.app`) на реальному iPhone (TestFlight). |

## Основні команди запуску

| Задача | Команда |
| :--- | :--- |
| Запустити конкретний тест на `dev` (дані залишаються для перегляду) | `npm run run:tests -- --env=dev --spec=<path>` |
| Запустити тест із автовидаленням контрактора й ордера | `npm run run:tests -- --env=dev --cleanup --spec=<path>` |
| Запуск smoke-тестів (DSB) | `npm run test:dsb:smoke` |
| Оновити реєстр тестів та Wiki | `npm run registry:sync && npm run wiki:sync` |
| Відкрити Allure-звіт | `npm run report:generate && npm run report:open` |
