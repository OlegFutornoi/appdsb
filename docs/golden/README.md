# Golden Examples & Top-10 Failure Checklist

Copy the structure of these real, reviewed, passing features instead of re-deriving it from prose. Start every new feature with `npm run scaffold:spec` (it generates this exact shape), then fill in scenario logic.

## Golden Exemplars (copy shape, not content)

| Layer         | Exemplar feature folder                                                                              | What it demonstrates                                                                                                                                               |
| :------------ | :--------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API (DSB CRM) | [`tests/api/dsb/promo-campaigns/`](../../tests/api/dsb/promo-campaigns/)                             | Positive/negative split, `support/` module, exact status + error keys, `CleanupRegistry` safety-net, `@prod_safe` vs `@mutating` split, BOLA/BFLA, mass assignment |
| Web (DSB HR)  | [`tests/web/dsb/hr/specs/onboarding-checklist/`](../../tests/web/dsb/hr/specs/onboarding-checklist/) | Page Object separation, API-grounded expected values, web-first assertions, feature README run table                                                               |
| Mobile (DS)   | [`tests/mobile/ds/specs/registration/`](../../tests/mobile/ds/specs/registration/)                   | `beforeEach` idempotent auth baseline, `afterEach` `CleanupRegistry`, Screen Objects in `support/`, `pollUntil` UI ↔ backend cross-check                           |

## Top-10 Failure Modes (each one is mechanically enforced — fix them BEFORE `npm run done`)

1. **Status-only assertion** — assert exact status AND Zod schema AND business values (`NO_BARE_LT_500`, `NO_SECURITY_BYPASS_STATUS_ONLY`).
2. **Ambiguous status arrays** (`[400, 409]`) — pin ONE code verified on a live env (`NO_AMBIGUOUS_STATUS_ARRAY`, AP-014).
3. **Mutation under `@prod_safe`** — any `POST`/`PUT`/`PATCH`/`DELETE` or fuzz payload means `@mutating` (`NO_PROD_SAFE_MUTATION`, `NO_PROD_SAFE_FUZZ`).
4. **Support code inside a spec** — helpers/types/constants/factories belong in `support/` (`SPEC_TESTS_ONLY`, AP-018).
5. **Missing cleanup** — register every created entity (also unexpected 200/201 in negative probes) in `CleanupRegistry` (`NEGATIVE_CREATE_CLEANUP_GUARD`).
6. **Sleeps and racy sync** — no `pause`/`waitForTimeout`; use `pollUntil()` / web-first assertions; async absence needs a positive sentinel first (AP-012, AP-015).
7. **Silent skips / conditional hedging** — never `if (!x) return;`, `if (await el.isVisible())` around assertions (AP-001, AP-021).
8. **Hardcoded env data** — URLs, phones, OTPs, bundle IDs only via `getEnv()` / `requireMobileEnv()`.
9. **Weak locators** — `~accessibilityId` → predicate → class chain (no XPath); `getByRole`/`getByTestId` on web; never guess, capture with `npm run dump:ds|dsb`.
10. **Unproven test** — a test that still passes when its assertions are inverted proves nothing. `npm run test:prove` must pass (flake gate + mutation gate).

## Prohibited Shortcuts To "Get Green" (reviewer blocks these as `blocker(masking)`)

Deleting or weakening an assertion · adding `test.skip` / `fixme` / `fail` · adding `eslint-disable` · raising `timeout` or `retries` · editing gate scripts, ESLint config, CI, or the baseline to silence a failure. If a gate fails twice, stop and use `systematic-debugging`; if the product behaves differently from the Redmine spec, mark `test.fixme` **with the ticket URL in the plan** and report it — never bend the assertion to match a bug.
