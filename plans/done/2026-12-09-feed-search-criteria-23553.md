# Feed Quick Filters & HR Order Criteria (#23553) — Zero-Trust Plan

> **Source of Truth:** Redmine [#23553](https://redmine.eco-n-tech.co.uk/issues/23553) (related mobile ticket [#23554](https://redmine.eco-n-tech.co.uk/issues/23554))
> **Plan Mode:** `FULL`
> **Plan Status:** `READY`
> **Evidence:** `evidence: N/A` (inline execution; live `dev` verified: 8/8 API + 2/2 HR Web + 14/14 infra + 849/849 mutation + `npm run verify`)

## Goals & Non-Goals

### Goals

- Verify and document all BE + FE requirements from Redmine `#23553` (including comment overrides in Journals `#125405`, `#125464`, `#125516`, `#125607`) against live `dev`.
- Build a typed `FeedFiltersApi` client, strict Zod v4 contracts (`feedFilters.schema.ts`), and declarative data-driven catalog (`feedFiltersCases.ts`) for `GET /v2/orders/order/feed-filters/`, `GET /v2/orders/order/open/` (`tags`, `brand`, `feed_tags`), and HR order dictionaries (`order-advantages`, `key-requirements`, `expirience-requirements`).
- Deliver comprehensive positive, negative, BVA, and OWASP security API test suites in `tests/api/ds/feed-filters/` covering all 8 tags, multi-tag AND intersection, multi-brand OR union, combined filters, recall + precision, and cleanup.
- Deliver Playwright HR WorkSpace Web tests in `tests/web/ds/hr/specs/order-criteria/` verifying Step 2 (`Переваги замовлення`) and Step 3 (`Ключові вимоги`, `Досвід`) chips match live BE dictionaries with zero runtime errors.
- Pass all static & registry gates (`npm run verify`, `npm run test:infra`, `npm run registry:sync`, `npm run wiki:sync`) and verify live execution on `dev`.

### Non-Goals (Out of Scope)

- Mobile iOS app UI chips (`#23554`) — separate mobile ticket/layer.
- Push subscription for search criteria — explicitly excluded in `#23553` ("Підписку поки не реалізовуємо!").
- Dynamic time-based computation of `night_shift` / `weekend` from Step 5 shift hours — BE explicitly deferred this in Journal `#125516` and implemented dictionary-backed tags instead.
- Enabling `remote` ("Віддалена робота") — intentionally disabled (`is_available: false`) until HR dictionary & `_tag_conditions` are added.

## Verified Facts (Evidence Ledger)

| Fact / Contract                                                                                                                                                         | Verification Source / Command                                       | Status     |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------ | :--------- |
| `GET /v2/orders/order/feed-filters/` returns `{ tags: [{ code, title, is_available }], brands: [{ name, logo }] }` (public, 200 OK)                                     | `npm run api:lookup -- feed-filters` + live `dev` probe             | `VERIFIED` |
| Exact 8 tags in order: `no_experience`, `night_shift`, `weekend`, `housing`, `own_car`, `reservation`, `teens` (`is_available: true`), `remote` (`is_available: false`) | Live `dev` `GET /v2/orders/order/feed-filters/` + Journal `#125516` | `VERIFIED` |
| `GET /v2/orders/order/open/` supports `tags` (comma-separated AND), `brand` (repeated param OR), and returns `feed_tags: [{ code, title }]` on items                    | `npm run api:lookup -- /v2/orders/order/open` + live `dev` probe    | `VERIFIED` |
| `GET /v1/orders/order-advantages/` (401 unauth; 200 auth) includes `З проживанням`, `З бронюванням`, `Нічні зміни`, `На вихідні`, `Робота для підлітків`                | Live `dev` authenticated probe                                      | `VERIFIED` |
| `GET /v1/orders/key-requirements/` (401 unauth; 200 auth) includes `Своє авто` (`is_visible: true`)                                                                     | Live `dev` authenticated probe                                      | `VERIFIED` |
| `GET /v1/orders/expirience-requirements/` (401 unauth; 200 auth) includes `Без досвіду`                                                                                 | Live `dev` authenticated probe                                      | `VERIFIED` |
| HR WorkSpace FE (`business-dev.dospravy.com.ua`) loads all 3 dictionaries and renders the chips on Step 2 & Step 3                                                      | Headless Playwright DOM inspection on `dev`                         | `VERIFIED` |
| `shared/api/common/ordersApi.ts` supports `extraPayloadFields` in `createVacancyAsHr` and `changeOrderStatusAsCrm` / `cleanupOrderAsCrm`                                | `read_file` on `shared/api/common/ordersApi.ts`                     | `VERIFIED` |
| `tests/web/ds/hr/pages/HrOrderSecurityPage.ts` exists as reference for HR OTP login & runtime guard                                                                     | `read_file` on `tests/web/ds/hr/pages/HrOrderSecurityPage.ts`       | `VERIFIED` |
| Proposed test IDs `[API-FEEDFILTER-001..008]` and `[HR-CRITERIA-001..002]` have zero collisions in `docs/test-registry.json`                                            | Registry prefix scan                                                | `VERIFIED` |

## Architectural Trade-offs

- **Option A (Chosen):** Create a dedicated `shared/api/ds/feedFiltersApi.ts` + strict Zod v4 `shared/api/ds/schemas/feedFilters.schema.ts` + declarative catalog `shared/helpers/feedFiltersCases.ts` driving all 8 tags, negative/BVA rows, and security payloads, paired with a dedicated `HrOrderCriteriaPage.ts` for HR Web Step 2/3.
    - _Pros:_ O(1) maintenance when a new tag (e.g., `remote` becoming available) is added; zero duplication across positive/negative/web specs; full Zod v4 contract coverage.
    - _Cons:_ Adds 3 focused shared files before specs.
- **Option B (Rejected):** Inline `fetch`/raw client calls and hardcoded tag loops directly inside `*.spec.ts` files.
    - _Why rejected:_ Violates Rule of Three / O(1) change-cost standard and weakens contract validation.
- **10x Change-Cost & Negative Constraints:** Enabling `remote` or adding a 9th tag requires editing only `shared/helpers/feedFiltersCases.ts`; DO NOT hardcode tag lists, dictionary titles, or BVA/security payloads inline inside `*.spec.ts`.

## Tasks & Dependency Graph

### T1: Shared Schemas, Data Catalog & Typed API Client `[parallel]`

- **Files:**
    - Create: `shared/api/ds/schemas/feedFilters.schema.ts`
    - Create: `shared/helpers/feedFiltersCases.ts`
    - Create: `shared/api/ds/feedFiltersApi.ts`
- **Test IDs & Tags:** Infrastructure (no spec IDs)
- [x] Create strict Zod v4 schemas (`feedFilterTagSchema`, `feedFilterBrandSchema`, `feedFiltersResponseSchema`, `orderAdvantageItemSchema`, `keyRequirementItemSchema`, `experienceRequirementItemSchema`, `feedOpenOrderItemSchema`, `feedOpenOrdersPageSchema`).
- [x] Create `shared/helpers/feedFiltersCases.ts` with canonical 8-tag catalog, HR dictionary expectations, negative/BVA tag & brand matrices, and OWASP security fuzz payloads.
- [x] Create `shared/api/ds/feedFiltersApi.ts` wrapping `GET /v2/orders/order/feed-filters/`, `GET /v2/orders/order/open/` (supporting repeated `brand` params via `URLSearchParams`), raw probes, and authenticated HR dictionary fetchers.
- [x] Verify via: `npm run typecheck`

### T2: DS Feed Filters API Specs (Positive, Negative, BVA, Security) `[depends: T1]`

- **Files:**
    - Create: `tests/api/ds/feed-filters/feed-filters.positive.api.spec.ts`
    - Create: `tests/api/ds/feed-filters/feed-filters.negative.api.spec.ts`
    - Create: `tests/api/ds/feed-filters/README.md`
- **Test IDs & Tags:**
    - `[API-FEEDFILTER-001]` `@ds_api @prod_safe @smoke @positive @orders`
    - `[API-FEEDFILTER-002]` `@ds_api @prod_safe @regression @positive @orders`
    - `[API-FEEDFILTER-003]` `@ds_api @mutating @regression @positive @orders`
    - `[API-FEEDFILTER-004]` `@ds_api @mutating @regression @positive @orders`
    - `[API-FEEDFILTER-005]` `@ds_api @mutating @regression @positive @orders`
    - `[API-FEEDFILTER-006]` `@ds_api @prod_safe @regression @negative @boundary @orders`
    - `[API-FEEDFILTER-007]` `@ds_api @prod_safe @regression @negative @boundary @orders`
    - `[API-FEEDFILTER-008]` `@ds_api @mutating @regression @security @orders`
- [x] Implement positive specs verifying `feed-filters` contract & order, HR dictionaries, all 7 available tags end-to-end (create -> activate -> filter recall + precision + `feed_tags` -> cleanup), multi-tag AND, multi-brand OR, combined filters (`tags` + `brand` + `q` + `city`), and `teens` / `brands` behavior.
- [x] Implement negative/BVA/security specs verifying `remote`/unknown/mixed/empty tags, brand comma/case/nonexistent boundaries, unauthenticated dictionary `401`, unsupported HTTP methods `405`, and `@mutating` SQLi/XSS/wildcard fuzzing with `results.length === 0` + `assertNoServerInfoLeak`.
- [x] Add `tests/api/ds/feed-filters/README.md` with Run Commands table first.
- [x] Verify via: `npx playwright test tests/api/ds/feed-filters/ --project=api`

### T3: HR WorkSpace Web Page Object & Specs `[depends: T1]`

- **Files:**
    - Create: `tests/web/ds/hr/pages/HrOrderCriteriaPage.ts`
    - Create: `tests/web/ds/hr/specs/order-criteria/order-criteria.positive.web.spec.ts`
    - Create: `tests/web/ds/hr/specs/order-criteria/order-criteria.negative.web.spec.ts`
    - Create: `tests/web/ds/hr/specs/order-criteria/README.md`
- **Test IDs & Tags:**
    - `[HR-CRITERIA-001]` `@ds_hr @prod_safe @regression @positive @orders`
    - `[HR-CRITERIA-002]` `@ds_hr @prod_safe @regression @negative @security @orders`
- [x] Create `HrOrderCriteriaPage` with runtime guard (zero `pageerror`, `console.error`, failed API calls) and Step 2/3 chip verification + selection helpers.
- [x] Implement positive Web spec verifying Step 2 (`Переваги замовлення`) & Step 3 (`Ключові вимоги`, `Досвід`) chips match live BE dictionaries and toggle cleanly.
- [x] Implement negative Web spec verifying unauthenticated `/workspace` redirects to `/login` without exposing criteria form or dictionaries.
- [x] Add `tests/web/ds/hr/specs/order-criteria/README.md` with Run Commands table first.
- [x] Verify via: `npx playwright test tests/web/ds/hr/specs/order-criteria/ --project=web`

### T4: Full Quality, Registry, Wiki & Live Execution Verification `[depends: T2, T3]`

- **Files:**
    - Modify: `docs/test-registry.md`
    - Modify: `docs/test-registry.json`
- [x] Run `npm run format && npm run registry:sync && npm run wiki:sync`.
- [x] Run `npm run verify && npm run test:infra`.
- [x] Run both new API and HR Web test suites on `dev` and confirm 100% pass with clean teardown.

## Review Focus (Top Failure Modes)

1. **Recall-Only Filter Assertions:** Every positive tag/brand filter test must assert BOTH recall (target order present) AND precision (every returned order carries the matching tag/brand). Covered in `T2`.
2. **Repeated `brand` Query Param Encoding:** `HttpClient` query object must not comma-join `brand`; `FeedFiltersApi` must build `URLSearchParams` with repeated `brand=A&brand=B` so brand names with commas never break. Covered in `T1` & `T2`.
3. **Leaked Mutating Orders on `dev`:** All seeded orders in `T2` must be registered in `CleanupRegistry` inside `afterEach` so failures never leave active orders polluting `feed-filters` brands. Covered in `T2`.
4. **Security Fuzz in `@prod_safe`:** SQLi/XSS/wildcard probes must be tagged `@mutating` (never `@prod_safe`) and assert `results.length === 0` + `assertNoServerInfoLeak` (no status-code-only checks). Covered in `T2`.
5. **HR Web Hidden-Step DOM / Runtime Errors:** Step 2 and Step 3 controls must be verified visibly after navigating steps with zero `console.error`/`pageerror`/4xx/5xx responses. Covered in `T3`.

## Findings & Discovered Weak Spots

- **Spec vs Implementation Divergence (Dynamic vs Dictionary Tags):** Original Figma / Danylo spec expected `night_shift` & `weekend` to be derived dynamically from Step 5 shift hours, and Step 2 to add only `З проживанням` & `З бронюванням`. Actual BE/FE implementation added `Нічні зміни`, `На вихідні`, and `Робота для підлітків` as explicit `order_advantages` dictionary items on Step 2 (confirmed in Journal `#125516`).
- **Duplicate Concept on HR Step 2:** Step 2 shows both `Робота для підлітків` under `Переваги замовлення` (`order_advantages`) and `Неповнолітні (16-18 років)` under `Чи пропонувати такі категорії кандидатів:` (`proposed_candidates`).
- **Dev Dictionary Hygiene:** `GET /v1/orders/order-advantages/` on `dev` contains leftover test item `"тестовий вибір"` (`66e56e33-9a99-4b3d-9bb3-19dc4c3d0bf1`).
- **Homoglyph Typos in Legacy Dictionary Titles:** Legacy items (`Свiй варiант`, `Фiзична витривалість`, `Вiдсутнiсть ...`) contain Latin `i` instead of Cyrillic `і`.
- **OpenAPI Schema Drift:** Live `GET /v2/orders/order/open/` returns `feed_tags: [{ code, title }]` and `order_advantages: [{ id, title }]`, whereas Swagger marks `order_advantages` as `type: "string"` and omits `feed_tags`.
- **Deployment Risk (Journal `#125607`):** Migration fix commit `172802294c7bbd325feb3346cfcb22f903ff579b` MUST be merged/deployed together with `#23553`.
