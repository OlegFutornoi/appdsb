# APPDS — Mobile UI Automation (iOS / TestFlight)

Автотести для нативних iOS-додатків на реальному iPhone (black-box, TestFlight):

- `DS/` — **До Справи** (`com.towork`)
- `DSB/` — **До Справи Бізнес** (`ua.com.dospravy.business.app`)
- `shared/` — спільні хелпери (`BaseScreen`, жести, `appLifecycle`)
- `config/` — конфіги WebdriverIO + Zod-валідація `.env` + Allure (скріншоти, XML, відео при фейлі)

## Швидкий старт

```bash
cp .env.example .env   # заповнити UDID, Bundle IDs, Team ID
npm install            # автоматично пропатчить WebDriverAgent (postinstall)
```

## Основні команди

| Команда                                          | Призначення                                                                                                   |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `npm run test:ds`                                | Запустити тести **До Справи (DS)**                                                                            |
| `npm run test:dsb`                               | Запустити тести **До Справи Бізнес (DSB)**                                                                    |
| `npm run report:generate && npm run report:open` | Згенерувати та відкрити Allure-звіт                                                                           |
| `npm run appium`                                 | Запустити Appium сервер (`--allow-cors`, працює з [inspector.appiumpro.com](https://inspector.appiumpro.com)) |
| `npm run dump:ds -- login`                       | Зберегти скріншот + `pageSource.xml` поточного екрану DS у `dumps/`                                           |
| `npm run dump:dsb -- login`                      | Зберегти скріншот + `pageSource.xml` поточного екрану DSB у `dumps/`                                          |
| `npm run lint`                                   | Перевірити код ESLint + `eslint-plugin-wdio`                                                                  |
| `npm run typecheck`                              | Перевірити типи TypeScript                                                                                    |
| `npm run devices`                                | Показати підключені iOS-пристрої та UDID                                                                      |
