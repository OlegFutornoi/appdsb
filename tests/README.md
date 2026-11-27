# Tests (`tests/`)

Єдиний корінь для всіх автотестів екосистеми **До Справи**:

```text
tests/
├── mobile/                      # Нативні iOS-додатки (WebdriverIO + Appium XCUITest)
│   ├── ds/                      # До Справи (com.towork) — npm run test:ds
│   │   ├── screens/             # Screen Objects (BaseScreen)
│   │   └── specs/               # <feature>/*.positive.spec.ts та *.negative.spec.ts
│   └── dsb/                     # До Справи Бізнес (ua.com.dospravy.business.app) — npm run test:dsb
│       ├── screens/
│       └── specs/
├── web/                         # Веб-кабінети (Playwright)
│   ├── crm/                     # Кабінет менеджера / агента (npm run test:crm)
│   │   ├── pages/
│   │   └── specs/
│   └── hr/                      # Кабінет HR / Бізнес-портал (npm run test:hr)
│       ├── pages/
│       └── specs/
└── api/                         # Backend API контракти (Zod) та OWASP Security (npm run test:api)
    ├── auth/
    └── security/
```

## Стандарти

- Усі тести згруповані по папках фіч (`<feature>/`); плоскі `*.spec.ts` у корені `specs/` заборонені.
- Позитивні (`*.positive.*.spec.ts`) та негативні/граничні (`*.negative.*.spec.ts`) сценарії завжди в окремих файлах.
- Імпорти між папками — лише через `@`-аліаси (`@config/*`, `@shared/*`, `@ds/*`, `@dsb/*`, `@tests/*`).
- Кожен тест починається з унікального ID (`[DS-AUTH-001]`, `[DSB-SMOKE-001]`, `[API-AUTH-001]`, `[CRM-ORDER-001]`, `[HR-SHIFT-001]`) і автоматично потрапляє в [docs/test-registry.md](../docs/test-registry.md) та [docs/test-registry.json](../docs/test-registry.json).
