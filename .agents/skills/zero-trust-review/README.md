# `zero-trust-review`

Скіл для двоетапного adversarial code review (**Stage 1: Spec Compliance → Stage 2: Code Quality & Risk**) із механічним AST-аудитом реального `git diff` через `verify-diff.mjs` та форматом **Conventional Comments**.

## Команди запуску

| Команда | Пояснення |
| :--- | :--- |
| `node .agents/skills/zero-trust-review/scripts/verify-diff.mjs` | Перевіряє весь поточний `git` working tree (staged + unstaged + untracked файли): blast-radius, розмір дифу, AST-силу тестів і витоки секретів. |
| `node .agents/skills/zero-trust-review/scripts/verify-diff.mjs --plan plans/active/<plan>.md` | Те саме + **Spec-vs-Diff Compliance**: звіряє змінені файли зі списком у плані (ловить scope creep) і показує прогрес чекбоксів `- [x]` / `- [ ]`. |
| `node .agents/skills/zero-trust-review/scripts/verify-diff.mjs --base main` | Перевіряє diff поточної гілки відносно `main` (`main...HEAD`) замість локального working tree. |
| `node .agents/skills/zero-trust-review/scripts/verify-diff.mjs --base main --plan plans/active/<plan>.md --strict` | Повна перевірка гілки проти `main` і плану у строгому режимі (будь-який `warning` також завершує перевірку з exit `1`). |
| `npm run verify` | Обов’язковий статичний гейт проєкту (`typecheck`, `lint`, `format:check`, `imports:check`, `audit:tests`, `registry:check`, `wiki:check`). |
| `npm run test:infra` | Обов’язковий інваріант-гейт, коли `verify-diff.mjs` визначає рівень ризику `HIGH_RISK` (зміни в `shared/`, `config/`, `scripts/` тощо). |

## Параметри `verify-diff.mjs`

- `--plan <path>` — шлях до активного плану в `plans/active/` для звірки скоупу та чекбоксів.
- `--base <ref>` — базова git-гілка або коміт (наприклад, `main`, `HEAD~1`) для порівняння `<ref>...HEAD`.
- `--strict` — трактувати всі `issue(...)` / `warning` як помилки (exit `1`).
- `--help` / `-h` — вивести коротку довідку по прапорцях.

## Що перевіряє `verify-diff.mjs`

| Перевірка | Префікс | Що ловить |
| :--- | :--- | :--- |
| **Blast-Radius Triage** | `LOW_RISK` / `MEDIUM_RISK` / `HIGH_RISK` | Автоматично визначає ризик за зміненими шляхами (`shared/`, `config/`, `scripts/` → `HIGH_RISK` + вимога `npm run test:infra`). |
| **Stacked-Diff Size** | `issue(stacked-diff):` | Попереджає, якщо в дифі > 10 кодових файлів або > 600 змінених рядків. |
| **Spec-vs-Diff (`--plan`)** | `issue(scope):` / `issue(spec):` | Виявляє змінені кодові файли поза планом і незакриті `- [ ]` чекбокси. |
| **Hollow Tests (AST)** | `blocker(test-strength):` | `test()` / `it()` із 0 асертів (немає `expect` / `assert` / `parse` / `verify`). |
| **Conditional Expect (AST)** | `issue(test-strength):` | `expect()` усередині `if (...)` без `else` (ризик порожнього «зеленого» проходження). |
| **Hardcoded Scalability (AST)** | `issue(scalability):` | ≥12 статичних `test()`/`it()` блоків в одному spec-файлі поза циклами (нагадує про ADR-001: Data-Driven Catalog замість хардкоду). |
| **Debug / Focus (AST)** | `blocker(debug):` | Залишені `.only(...)` або `debugger`. |
| **Swallowed Errors (AST)** | `blocker(error-handling):` | Порожні `catch {}` блоки у змінених `.ts`/`.mjs` файлах. |
| **Secret Scan** | `blocker(security):` | Захардкоджені Bearer JWT, приватні ключі, AWS-ключі у змінених файлах. |

## Коди виходу

- **`0`** — `PASS` (0 блокерів; у звичайному режимі допускаються `issue(...)` попередження).
- **`1`** — `FAIL` (є 1+ `blocker(...)`, або є попередження у режимі `--strict`).
