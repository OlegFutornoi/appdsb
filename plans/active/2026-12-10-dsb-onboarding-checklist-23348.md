# DSB Manager Onboarding Checklist "Швидкий старт" (`#23348` / `#23580`)

> **Source of Truth:** Redmine [#23348](https://redmine.eco-n-tech.co.uk/issues/23348) (FE) & [#23580](https://redmine.eco-n-tech.co.uk/issues/23580) (BE) · Planning: `#23071` · Dependency: `#23575` · BE `MR !161` (`development`) · FE `origin/develop`.
> **Environment:** Deployed on **`dev`** (`dev-business.dospravy.com.ua` / `dev-business-workspace.dospravy.com.ua`). Not yet on `staging`/`prod` (no `@prod` tag).
> **Evidence:** `evidence: N/A` (live `dev` verification: 3/3 API + 3/3 Business Workspace Web Desktop/Mobile tests passed, `npm run verify` & `npm run test:infra` passed).

## 1. Requirements Checklist (Traceability Matrix)

### Backend (`#23580` & `fe-contract-23580-onboarding.md`)

- [x] **REQ-BE-01:** `GET /v1/users/portal-features/` returns `onboarding_checklist: { business: boolean }` with NO `crm` key — `[API-ONBOARD-001]`
- [x] **REQ-BE-02:** `GET /v1/users/contact-person/me/` (and `/supervisor/me/`) does NOT leak `steps`, `started`, `celebration_seen`, `onboarding_visible`, `current_step`, `step_status`, `reason`, `percent`, and includes `can_access_hr_applications` — `[API-ONBOARD-001]`
- [x] **REQ-BE-03:** `GET /v1/users/contact-person/onboarding/` returns `200` with exact 3 keys (`steps`, `started`, `celebration_seen`), 4 step keys (`create_order`, `pick_workers`, `confirm_shift`, `rate_workers`) each having `{ done: boolean, available: boolean }`, and `create_order.available === true` — `[API-ONBOARD-001]`
- [x] **REQ-BE-04:** `GET /onboarding/` ignores query params (`scope=group`, `tab`, `action`) and does not mutate state — `[API-ONBOARD-001]`
- [x] **REQ-BE-05:** `POST /v1/users/contact-person/onboarding/` with `{ "action": "start" }` returns `200` with identical schema, is idempotent, ignores extra/mass-assignment fields (`started: false`, `celebration_seen: true`, legacy fields), and does not alter `celebration_seen` — `[API-ONBOARD-002]`
- [x] **REQ-BE-06:** `POST /onboarding/` rejects empty body `{}`, unknown actions (`"reset"`), legacy contract bodies, `action: null`, query-only `?action=start`, and fuzz payloads with `400 {"detail": "Unknown action."}` and zero server info leak — `[API-ONBOARD-003]`
- [x] **REQ-BE-07:** Strict role & auth boundaries: `contact-person` calling `/users/supervisor/onboarding/` (GET/POST) → `403`; `agent` calling either URL → `403`; unauthenticated / invalid JWT → `401` — `[API-ONBOARD-003]`

### Frontend Integration (`#23348` — Desktop & Mobile Business Workspace)

- [x] **REQ-FE-01:** Feature flag gate: when `onboarding_checklist.business === true`, FE calls `GET /v1/users/contact-person/onboarding/` and renders «Швидкий старт» popup with live progress counter & ring (`3/4`, `75%`) on both Desktop (`1440×900`) and Mobile (`390×844`) — `[HR-ONBOARD-001]`
- [x] **REQ-FE-02:** Collapse/expand behavior: clicking `✕` collapses popup into circular progress ring (sidebar bottom on desktop, bottom-right on mobile); clicking ring re-expands popup — `[HR-ONBOARD-001]`
- [x] **REQ-FE-03:** Start card flow (`started: false`, `< 4` done): displays start card «Ваш чекліст налаштування» + «Завершити налаштування», clicking CTA sends `POST /onboarding/` `{"action":"start"}` and transitions to 4-step checklist (`0/4`) — `[HR-ONBOARD-002]`
- [x] **REQ-FE-04:** Step visual states & navigation: `done: true` renders green checkmark + strikethrough (even when `available: true`); `done: false, available: true` renders enabled blue CTA button navigating to `/order`, `/activeOrders`, `/workspace`, `/shift-rating`; `done: false, available: false` renders disabled grey state — `[HR-ONBOARD-001]`, `[HR-ONBOARD-002]`
- [x] **REQ-FE-05:** Company without HR applications access (`can_access_hr_applications: false`): `pick_workers` shows «Ми підбираємо виконавців» without button when `done: false`, and shows normal crossed-out step without platform text when `done: true` — `[HR-ONBOARD-002]`
- [x] **REQ-FE-06:** Completion celebration (`4/4` done): when `celebration_seen: false`, renders «Готово, вітаємо!» screen and sends `POST {"action":"celebration_seen"}`; when `celebration_seen: true`, widget is hidden — `[HR-ONBOARD-002]`
- [x] **REQ-FE-07:** Feature flag OFF (`onboarding_checklist.business: false` or missing key): widget is NOT rendered and FE makes ZERO requests to `/onboarding/` — `[HR-ONBOARD-003]`
- [x] **REQ-FE-08:** Error resilience: raw BE error `"Unknown action."` is never shown to the user in UI — `[HR-ONBOARD-003]`

## 2. Test Suite Inventory

### Backend API (`tests/api/dsb/onboarding/`)

1. `[API-ONBOARD-001]` (`onboarding.positive.api.spec.ts`) — Portal features flag, `/me/` non-leak + `can_access_hr_applications`, strict `GET /v1/users/contact-person/onboarding/` contract, and query-param invariance.
2. `[API-ONBOARD-002]` (`onboarding.positive.api.spec.ts`) — `POST /v1/users/contact-person/onboarding/` `{ action: "start" }` idempotency & mass-assignment resistance.
3. `[API-ONBOARD-003]` (`onboarding.negative.api.spec.ts`) — Invalid/legacy/fuzz `POST` actions (`400 Unknown action.`), cross-role URL isolation (`403`), agent isolation (`403`), and unauthenticated/invalid-token rejection (`401`).

### Business Workspace Frontend Integration (`tests/web/dsb/hr/specs/onboarding-checklist/`)

4. `[HR-ONBOARD-001]` (`onboarding-checklist.positive.web.spec.ts`) — Live BE+FE integration on `dev` (Desktop + Mobile): real `/portal-features/` + `/onboarding/` fetch, live `3/4` (`75%`) rendering, collapse `✕` ↔ progress ring, and `/shift-rating` CTA navigation.
5. `[HR-ONBOARD-002]` (`onboarding-checklist.positive.web.spec.ts`) — Full state-machine UI integration: start card → `POST start`, 0% unavailable steps, `can_access_hr_applications: false` copy (undone vs done), 100% celebration screen, and `celebration_seen: true` hidden state.
6. `[HR-ONBOARD-003]` (`onboarding-checklist.negative.web.spec.ts`) — Feature flag OFF blocks widget & `/onboarding/` network calls; `400 Unknown action.` never leaks raw English error to UI.

## 3. Execution Checklist

- [x] Analyze `#23348`, `#23580`, `fe-contract-23580-onboarding.md` and probe live `dev` BE + FE (Desktop & Mobile)
- [x] Add Zod schemas (`shared/api/dsb/schemas/onboarding.schema.ts`) & typed client (`shared/api/dsb/onboardingApi.ts`)
- [x] Author & run live `dev` Backend API specs (`[API-ONBOARD-001..003]` — 3/3 passed)
- [x] Author & run live `dev` Business Workspace FE Web specs (`[HR-ONBOARD-001..003]` — 3/3 passed) + Page Object
- [x] Add feature READMEs, run `registry:sync`, `wiki:sync`, `repo:map`, `npm run verify`, `npm run test:infra`
