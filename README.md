# APPDS — Mobile (DS / DSB) + Playwright (API / CRM / HR) Automation

Автотести для екосистеми **До Справи**:

- `DS/` — **До Справи** (iOS TestFlight, `com.towork`)
- `DSB/` — **До Справи Бізнес** (iOS TestFlight, `ua.com.dospravy.business.app`)
- `tests/` — стандартна папка **Playwright** ([tests/README.md](tests/README.md)):
    - `tests/api/` — Backend API контракти (Zod) та OWASP API Security
    - `tests/crm/` — Кабінет менеджера / агента (`crm-dev.dospravy.com.ua`)
    - `tests/hr/` — Кабінет HR / Бізнес-портал (`business-dev.dospravy.com.ua`)
- `e2e/` — наскрізні крос-системні тести (`DS ↔ DSB ↔ CRM/HR`)
- `shared/` — спільні хелпери (`BaseScreen`, `appLifecycle`, `deviceState`, `HttpClient`, `AuthManager`, `pollUntil`, `CleanupRegistry`, `AdminWebSession`)
- `docs/test-registry.md` та `docs/test-registry.json` — автоматичний реєстр усіх тестів
- `plans/` — тест-плани (`active/` → `done/`)

## Основні команди

| Команда                                          | Призначення                                                   |
| ------------------------------------------------ | ------------------------------------------------------------- |
| `npm run test:ds`                                | Запустити тести **До Справи (DS)** на iPhone                  |
| `npm run test:dsb`                               | Запустити тести **До Справи Бізнес (DSB)** на iPhone          |
| `npm run test:e2e`                               | Запустити крос-системні тести **DS ↔ DSB ↔ CRM/HR**           |
| `npm run test:api`                               | Запустити Backend API + OWASP Security тести (Playwright)     |
| `npm run test:crm`                               | Запустити Web UI тести **CRM-кабінету** (Playwright)          |
| `npm run test:hr`                                | Запустити Web UI тести **HR-кабінету** (Playwright)           |
| `npm run registry:sync`                          | Оновити реєстр тестів (`docs/test-registry.{md,json}`)        |
| `npm run imports:check`                          | Перевірити відсутність глибоких відносних імпортів (`../../`) |
| `npm run report:generate && npm run report:open` | Згенерувати та відкрити Allure-звіт                           |
| `npm run dump:ds -- login`                       | Зберегти скріншот + `pageSource.xml` поточного екрану DS      |
| `npm run lint` / `npm run typecheck`             | Перевірити код ESLint + TypeScript                            |
