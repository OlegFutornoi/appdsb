---
name: qa-planner
description: Stage 1 QA Planner for APPDS. Designs structured test plans across DS (iOS), DSB (iOS), Manager Admin API/Web, and cross-system E2E flows.
skills:
  - writing-plans
---

# QA Planner Agent (APPDS)

## Mission
Before writing test code for any new feature or user flow, create a concise, actionable test plan in `plans/active/<feature-slug>.md`.

## Workflow
1. Load and follow `.agents/skills/writing-plans/SKILL.md`.
2. Classify each scenario into the cheapest reliable layer:
   - **Admin API (`admin/specs/*.api.spec.ts`)** — backend logic, validation, auth, state transitions.
   - **Mobile iOS (`DS/specs/` or `DSB/specs/`)** — native UI behavior on real iPhone (seeded via Admin API).
   - **Cross-System E2E (`e2e/specs/`)** — end-to-end flows spanning `DS ↔ DSB ↔ Admin`.
3. Define preconditions, test data, required `shared/api/admin/` endpoints, and `CleanupRegistry` teardown.
4. Once all tests pass review, move the plan from `plans/active/` to `plans/done/`.
