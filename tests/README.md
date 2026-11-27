# Playwright Tests (`tests/`)

Стандартна директорія Playwright для тестування бекенд API та веб-кабінетів екосистеми **До Справи**.

## Структура

```text
tests/
├── api/                         # Backend API & OWASP Security (npm run test:api)
│   ├── auth/
│   │   ├── crm-auth.positive.api.spec.ts
│   │   └── crm-auth.negative.api.spec.ts
│   └── security/
│       └── auth-security.negative.api.spec.ts
├── crm/                         # Кабінет менеджера / агента (crm-dev.dospravy.com.ua, npm run test:crm)
│   ├── pages/                   # Playwright Page Objects для CRM
│   └── specs/                   # <feature>/*.positive.web.spec.ts та *.negative.web.spec.ts
└── hr/                          # Кабінет HR / Бізнес-портал (business-dev.dospravy.com.ua, npm run test:hr)
    ├── pages/                   # Playwright Page Objects для HR-кабінету
    └── specs/                   # <feature>/*.positive.web.spec.ts та *.negative.web.spec.ts
```

## Правила

- Позитивні (`*.positive.*.spec.ts`) та негативні/граничні (`*.negative.*.spec.ts`) тести завжди в окремих файлах усередині папки фічі.
- Усі імпорти між папками — виключно через `@`-аліаси (`@config/*`, `@shared/*`, `@tests/*`).
- Кожен тест починається з унікального ID (`[API-AUTH-001]`, `[CRM-ORDER-001]`, `[HR-SHIFT-001]`) і автоматично потрапляє в [docs/test-registry.md](../docs/test-registry.md) та [docs/test-registry.json](../docs/test-registry.json) через `npm run registry:sync`.
