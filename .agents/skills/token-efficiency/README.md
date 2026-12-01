# `token-efficiency`

Скіл та набір утиліт для зменшення споживання токенів у 2–4 рази (AST repo-map, стиснення iOS XML-дампів, failure-only запуск тестів, `headroom` MCP та дисципліна контексту).

## Команди запуску

| Команда | Пояснення |
| :--- | :--- |
| `npm run repo:map` | Генерує компактну AST-карту символів [docs/repo-map.md](../../../docs/repo-map.md) для `shared/`, `screens/` та `pages/` (читаєте 1 файл замість 15+). |
| `npm run repo:map:check` | Перевіряє, чи актуальний `docs/repo-map.md` (exit `0` = OK, `1` = потрібно перегенерувати). |
| `node scripts/generate-repo-map.mjs --stdout` | Виводить AST-карту напряму в stdout без запису у файл. |
| `npm run dump:ds -- [screen-name]` / `npm run dump:dsb -- [screen-name]` | Знімає екран iPhone та автоматично зберігає компактний `<name>.compact.txt` (-75–85% розміру) поруч із сирим `.xml` і `.png`. |
| `npm run dump:compress -- dumps/<file>.xml` | Стискає вже існуючий сирий iOS XML-дамп у `<file>.compact.txt` (викидає `visible="false"`, координати й порожні обгортки). |
| `npm run dump:compress -- dumps/<file>.xml --include-hidden` | Те саме, але залишає також приховані елементи (з поміткою `hidden`). |
| `npm run run:compact -- <command>` | Запускає будь-яку команду (`npm run test:api`, `npm run verify`, `npx playwright test ...`): при `PASS` виводить 3–5 рядків, при `FAIL` — тільки помилки, `Expected/Received` і верхні фрейми стеку. Повний лог завжди зберігається в `logs/compact-last.log`. |
| `npm run api:lookup -- <keyword>` | Точковий пошук ендпоінта в OpenAPI-кеші замість читання повного Swagger JSON. |

## Інструменти контексту (MCP та чат)

- **`headroom` MCP (`headroom_compress` / `headroom_retrieve` / `headroom_stats`)** — зворотне стиснення великих JSON, логів Appium/Proxyman і довгих Redmine-тредів без втрати доступу до оригіналу.
- **`research`-субагент** — ізольована розвідка по великих логах і кодовій базі, яка повертає в головний чат лише коротку вижимку.
- **`/compact`** — команда чату для стиснення контексту після завершення етапу в довгій сесії.
