# Web Tests — DSB HR Cabinet

> Auto-generated from `tests/web/dsb/hr/specs/*/README.md`. Do not edit directly — update the feature `README.md` and run `npm run wiki:sync`.

Playwright Web UI тести DSB HR / Бізнес-порталу.

## Зміст

- [`onboarding-checklist`](#onboarding-checklist)

---

<a id="onboarding-checklist"></a>

## DSB Manager Onboarding Checklist Web UI Tests (`#23348`, `#23580`)

> **Source of Truth:** Redmine [#23348](https://redmine.eco-n-tech.co.uk/issues/23348) (FE) & [#23580](https://redmine.eco-n-tech.co.uk/issues/23580) (BE). Covers Business Workspace (`DSB_BUSINESS_WEB_URL`) Desktop & Mobile onboarding checklist integration, state transitions, feature flag gate, and error resilience.

### Run Commands

| Scenario / Suite                                  | Command                                                                                                                                         |
| :------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------- |
| All DSB Onboarding Web UI tests (dev)             | `npm run run:tests -- web --env=dev --spec=tests/web/dsb/hr/specs/onboarding-checklist`                                                         |
| Positive Desktop + Mobile (`HR-ONBOARD-001..002`) | `npm run run:tests -- web --env=dev --spec=tests/web/dsb/hr/specs/onboarding-checklist/onboarding-checklist.positive.web.spec.ts`               |
| Negative & Flag Gate (`HR-ONBOARD-003`)           | `npm run run:tests -- web --env=dev --spec=tests/web/dsb/hr/specs/onboarding-checklist/onboarding-checklist.negative.web.spec.ts`               |
| Live HR rollout flag                              | `npm run run:tests -- --env=prod --tag=@prod_safe --spec=tests/web/dsb/hr/specs/onboarding-checklist/onboarding-checklist.positive.web.spec.ts` |

### Coverage Summary

- **`onboarding-checklist.positive.web.spec.ts`** (`@dsb_hr @prod_safe @regression @positive @orders`):
    - `[HR-ONBOARD-001]` Live BE+FE integration on Desktop (`1440×900`) and Mobile (`390×844`): real `/portal-features/` + `/onboarding/` fetch, live progress counter & ring, collapse `✕` ↔ ring toggle, and `/shift-rating` navigation.
    - `[HR-ONBOARD-002]` Full state-machine UI integration: start card → `POST start`, 0% unavailable steps, `can_access_hr_applications: false` copy (undone vs done), 100% celebration screen, and `celebration_seen: true` hidden state.
- **`onboarding-checklist.negative.web.spec.ts`** (`@dsb_hr @prod_safe @regression @negative @boundary @orders`):
    - `[HR-ONBOARD-003]` Feature flag OFF blocks widget rendering and `/onboarding/` network calls; `400 Unknown action.` never leaks raw English error text to UI.

---
