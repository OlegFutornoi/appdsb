# SPEC_TESTS_ONLY Cleanup Plan — Layer 4: Mobile iOS (`tests/mobile/`)

> **Plan Status:** `VERIFIED`
> **Implementation Commit:** `1a90d4f`
> **Scope:** `14` files / `150` legacy baseline declarations in `config/spec-content-baseline.json`
> **Rule:** `SPEC_TESTS_ONLY` (`AP-018`) — [coding-guardrails.md](../../../.agents/rules/coding-guardrails.md)
> **Order:** 4 of 4 (`web` → `e2e` → `api` → `mobile`)
> **Note:** Largest per-file declaration count (`feed-calendar.positive.spec.ts` has `35` items). Do 1–2 features per PR and verify on a real iPhone before merging when possible.

## 1. Conditions & Requirements (Mandatory for Any Agent/Model)

1. **What may stay inside `*.spec.ts`:**
    - `import` statements
    - `describe(...)` blocks
    - `it(...)` declarations, scenario steps, and assertions
    - `before` / `after` / `beforeEach` / `afterEach` hooks (including mandatory `MOBILE_BEFORE_EACH_AUTH_GUARD`!)
    - Runner configuration (`this.timeout(...)`)
    - Uninitialized hook-shared `let` declarations (`let contractorId: string;`)
2. **What MUST be moved out of `*.spec.ts`:**
    - Helper functions, `function` declarations, arrow-function helpers (including those defined _inside_ `it()` or hooks)
    - `type`, `interface`, `enum`, `class` declarations
    - Constants, case tables, payload builders, fixtures, factories, reusable setup/teardown
3. **Where to put extracted code:**
    - Feature-local code → `<feature>/support/<name>.support.ts`.
    - Keep the feature folder root strictly to `*.spec.ts` and `README.md`.
    - Screen logic belongs in `tests/mobile/{ds,dsb}/screens/`, cross-feature helpers in `shared/helpers/`.
4. **Hard Prohibitions:**
    - **DO NOT** break `MOBILE_BEFORE_EACH_AUTH_GUARD`: every non-smoke mobile spec must keep `beforeEach(...)` with idempotent auth reconciliation (`ensureLoggedIn`, `isAuthenticated`, `isGuest`, `ensureLoggedOut`, or `logout`) visible inside the spec's `beforeEach` body.
    - **DO NOT** import `tests/mobile/ds/` into `tests/mobile/dsb/` or vice versa.
    - **DO NOT** introduce `driver.pause()`, raw selectors in specs, or `Promise.all()` against WDA.
    - **DO NOT** change Test IDs (`[DS-...]`, `[DSB-...]`), tags, `CleanupRegistry` order (UI logout BEFORE backend delete!), or Redmine URLs in `describe(...)`.
    - **DO NOT** use deep relative imports (`../../`). Always use path aliases (`@config/*`, `@shared/*`, `@ds/*`, `@dsb/*`, `@tests/*`).
    - **DO NOT** add entries to `config/spec-content-baseline.json` (`SPEC_BASELINE_FROZEN`).
    - **DO** remove each cleaned file's key from `config/spec-content-baseline.json` (`SPEC_BASELINE_STALE`).

## 2. Step-by-Step Algorithm per File

1. Open the `*.spec.ts` file and list every non-test declaration.
2. Move them verbatim with `export` into `<feature>/support/<specBase>.support.ts` (explicit types, no `any`).
3. Import via `@ds/specs/<feature>/support/...js` or `@dsb/specs/<feature>/support/...js` (or `@tests/mobile/...`).
4. Keep the `beforeEach` auth guard call directly in `*.spec.ts` so `MOBILE_BEFORE_EACH_AUTH_GUARD` continues to pass.
5. Delete that file's entry from `config/spec-content-baseline.json`.
6. Run `node scripts/audit-tests.mjs <path-to-spec>` and confirm `zero AST guardrail violations`.
7. Mark `[x]` in the checklist below.

## 3. Target Files Checklist (`14` files, `150` items)

### Batch A — Small files (`4` files, `9` items)

- [x] `tests/mobile/ds/specs/auth/phone-otp-login.negative.spec.ts` (`2`)
- [x] `tests/mobile/ds/specs/auth/phone-otp-login.positive.spec.ts` (`3`)
- [x] `tests/mobile/ds/specs/order-shift-calendar/order-shift-calendar.negative.spec.ts` (`2`)
- [x] `tests/mobile/ds/specs/order-shift-calendar/order-shift-calendar.positive.spec.ts` (`2`)

### Batch B — Registration & Feed Chips (`4` files, `31` items)

- [x] `tests/mobile/ds/specs/registration/contractor-registration.negative.spec.ts` (`5`)
- [x] `tests/mobile/ds/specs/registration/contractor-registration.positive.spec.ts` (`5`)
- [x] `tests/mobile/ds/specs/feed-chips/feed-chips.negative.spec.ts` (`7`)
- [x] `tests/mobile/ds/specs/feed-chips/feed-chips.positive.spec.ts` (`14`)

### Batch C — CRM Invites & Shift Queue (`4` files, `67` items)

- [x] `tests/mobile/ds/specs/crm-invites/crm-invites.positive.spec.ts` (`16`)
- [x] `tests/mobile/dsb/specs/crm-invites/crm-invites.positive.spec.ts` (`19`)
- [x] `tests/mobile/ds/specs/shift-queue/shift-queue.negative.spec.ts` (`16`)
- [x] `tests/mobile/ds/specs/shift-queue/shift-queue.positive.spec.ts` (`16`)

### Batch D — Feed Calendar (`2` files, `43` items)

- [x] `tests/mobile/ds/specs/feed-calendar/feed-calendar.negative.spec.ts` (`8`)
- [x] `tests/mobile/ds/specs/feed-calendar/feed-calendar.positive.spec.ts` (`35`)

## 4. Verification Gates (Run After Every Batch)

```bash
npx prettier --write tests/mobile config/spec-content-baseline.json
npm run typecheck
npm run lint
npm run imports:check
npm run audit:tests
npm run registry:check
npm run wiki:check
npm run repo:map:check
```

Optional real-iPhone verification (when device is connected):

```bash
npx wdio run ./config/wdio.ds.conf.ts --spec="tests/mobile/ds/specs/<feature>/<file>.spec.ts"
```

## 5. Done Criteria

- All 14 checkboxes above are `[x]`.
- `config/spec-content-baseline.json` is empty (`{}`).
- All static gates exit with code `0` and `0` warnings.

## Findings

- VERIFIED: 14/14 файлів, 150 записів вилучено, загальний baseline порожній. Mocha `--dry-run` підтвердив збіг усіх 41 Mobile та 14 E2E назв сценаріїв і порядку їх реєстрації з початковим станом. За вказівкою користувача виконання на iPhone пропущено. `npm run verify` та `npm run test:infra` пройшли (16/16 infra).

- Рішення: збережено окремий стан кожного suite, включно з початковими значеннями та наявними hooks. Фабрики й об’єкти стану винесено в `support/`. Зміни попереднього захисту baseline перенесено в окремий worktree разом із планами.

- Pre-commit виявив порожній `catch` у перевірці baseline. За відсутності файла в HEAD перевірка порівнює зміни з порожнім baseline, а помилки Git чи JSON блокують коміт.
