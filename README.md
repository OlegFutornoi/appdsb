# APPDS — Mobile + Admin API/Web E2E Automation

Автотести для екосистеми **До Справи**:

- `DS/` — **До Справи** (iOS TestFlight, `com.towork`)
- `DSB/` — **До Справи Бізнес** (iOS TestFlight, `ua.com.dospravy.business.app`)
- `admin/` — **Кабінет менеджера** (API-first + опціональний Playwright Web UI)
- `e2e/` — наскрізні крос-системні тести (`DS ↔ DSB ↔ Admin`)
- `shared/` — спільні хелпери (`BaseScreen`, `appLifecycle`, `HttpClient`, `AuthManager`, `pollUntil`, `CleanupRegistry`, `AdminWebSession`)
- `plans/` — тест-плани (`active/` → `done/`)

## Швидкий старт

```bash
cp .env.example .env   # заповнити UDID, Bundle IDs, Team ID та Admin URL/креди
npm install            # автоматично пропатчить WebDriverAgent (postinstall)
```

## Основні команди

| Команда                                          | Призначення                                                                                              |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `npm run test:ds`                                | Запустити тести **До Справи (DS)** на iPhone                                                             |
| `npm run test:dsb`                               | Запустити тести **До Справи Бізнес (DSB)** на iPhone                                                     |
| `npm run test:e2e`                               | Запустити крос-системні тести **DS ↔ DSB ↔ Admin**                                                       |
| `npm run test:admin:api`                         | Запустити API-тести кабінету менеджера (Playwright)                                                      |
| `npm run test:admin:web`                         | Запустити Web UI тести кабінету менеджера (Playwright)                                                   |
| `npm run report:generate && npm run report:open` | Згенерувати та відкрити Allure-звіт                                                                      |
| `npm run appium`                                 | Запустити Appium сервер (`--allow-cors`, для [inspector.appiumpro.com](https://inspector.appiumpro.com)) |
| `npm run dump:ds -- login`                       | Зберегти скріншот + `pageSource.xml` поточного екрану DS у `dumps/`                                      |
| `npm run dump:dsb -- login`                      | Зберегти скріншот + `pageSource.xml` поточного екрану DSB у `dumps/`                                     |
| `npm run lint`                                   | Перевірити код (ESLint + `wdio` + `playwright`)                                                          |
| `npm run typecheck`                              | Перевірити типи TypeScript                                                                               |
| `npm run devices`                                | Показати підключені iOS-пристрої та UDID                                                                 |
