# `zero-trust-planning`

Скіл для evidence-first планування задач (`LITE` / `FULL`), виявлення прогалин до написання коду та механічної перевірки плану через `verify-plan.mjs`.

## Команди запуску

| Команда | Пояснення |
| :--- | :--- |
| `node .agents/skills/zero-trust-planning/scripts/verify-plan.mjs plans/active/<plan>.md` | Перевіряє вказаний план у `plans/active/` за всіма механічними правилами (exit `0` = PASS, `1` = FAIL). |
| `npm run api:lookup -- <keyword>` | Шукає реальні ендпоінти, методи та схеми у локальному OpenAPI-кеші перед додаванням їх у план. |
| `npm run api:sync -- --refresh` | Оновлює локальний OpenAPI-кеш із живого Swagger, якщо контракти застаріли. |
| `npm run dump:ds` / `npm run dump:dsb` | Знімає актуальну iOS-ієрархію екрана DS / DSB для перевірки реальних локаторів перед плануванням. |

## Що перевіряє `verify-plan.mjs`

| Правило | Що ловить |
| :--- | :--- |
| `MISSING_SECTION` | Відсутність обов’язкових секцій (`Source of Truth`, `Requirements Checklist`, `Dataset & Setup Architecture`, `Implementation Plan`, `Goals`, `Non-Goals`, `Verified Facts`, `Tasks`, `Review Focus`, `Test List`). |
| `EMPTY_NON_GOALS` | Порожня секція `Non-Goals / Out of Scope` (захист від розповзання скоупу). |
| `MISSING_DATASET_MATRIX` | У плані режиму `FULL` секція `Dataset & Setup Architecture` не містить таблиці датасету з конкретними сутностями/умовами (`D1`, ролі, стани, створення/очищення). |
| `MISSING_EXECUTION_SEQUENCE` | У плані режиму `FULL` не визначена обов’язкова 3-етапна послідовність виконання (`Stage A` Dataset -> `Stage B` API-level Setup -> `Stage C` Test Execution). |
| `NO_VERIFIED_EVIDENCE` | У таблиці `Verified Facts` немає жодного рядка зі статусом `VERIFIED`. |
| `MISSING_FILE` | Існуючий файл під `Modify:` / `Read:` / `Existing:` відсутній на диску (`fs.existsSync`). |
| `UNRESOLVED_BLOCKER` | У плані зі статусом `Plan Status: READY` залишилися `[UNVERIFIED]`, `TBD`, `TODO` або `???`. |
| `DUPLICATE_TEST_ID` | Запланований `[PREFIX-FEATURE-NNN]` уже існує в `docs/test-registry.json` (і відповідний spec не вказано під `Modify:`). |
| `NO_TASKS` / `NO_VERIFICATION_CMD` | Відсутні чекбокси `- [ ]` або конкретна команда перевірки (`npm run ...` / `npx ...`). |
| `MISSING_TRADEOFFS` / `INSUFFICIENT_TRADEOFFS` | У плані режиму `FULL` відсутня секція `Architectural Trade-offs` або в ній порівняно менше 2 варіантів (блокує наївний хардкод замість data-driven/масштабованого рішення). |

## Коди виходу

- **`0`** — `PASS` (0 помилок, план готовий до виконання або узгодження).
- **`1`** — `FAIL` (є помилки, які потрібно виправити до старту Stage 2).
