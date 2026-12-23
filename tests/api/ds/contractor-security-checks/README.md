# DS Contractor Security Checks API (`#23694`)

> **Source of Truth:** Redmine [#23694](https://redmine.eco-n-tech.co.uk/issues/23694)

## Run Commands

| Scenario / Suite           | Command                                                                                                                                 |
| :------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- |
| Full feature (`dev`)       | `npm run run:tests -- api --env=dev --spec=tests/api/ds/contractor-security-checks`                                                     |
| Full feature (`staging`)   | `npm run run:tests -- api --env=staging --spec=tests/api/ds/contractor-security-checks`                                                 |
| Positive specs only        | `npm run run:tests -- api --env=staging --spec=tests/api/ds/contractor-security-checks/contractor-security-checks.positive.api.spec.ts` |
| Negative & RBAC specs only | `npm run run:tests -- api --env=staging --spec=tests/api/ds/contractor-security-checks/contractor-security-checks.negative.api.spec.ts` |
| Single case by ID          | `TEST_ENV=dev npx playwright test --config=config/playwright.config.ts tests/api/ds/contractor-security-checks -g API-CSB-011`          |

## Coverage Summary

### `contractor-security-checks.positive.api.spec.ts`

- `[API-CSB-001]` Empty list for fresh contractor; `POST` `passed` without `check_date` defaults to today and `is_valid=true`.
- `[API-CSB-002]` `POST` `pending` with `check_date`/`comment`, then `PATCH` `pending -> passed -> failed -> passed` preserves `id`.
- `[API-CSB-003]` `PATCH` metadata preserves `status`; `status` + `comment` preserves comment; `status` without `comment` clears comment.
- `[API-CSB-004]` Expired check (`passed` + old `check_date`) checks `valid_until`/`is_valid`, and renewal restores `is_valid=true`.
- `[API-CSB-005]` Applying to an SB shift automatically transitions check to `pending` and clears previous comment.
- `[API-CSB-006]` `PATCH` `status=failed` refuses SB shift while keeping decoy non-SB shift in `applied`.
- `[API-CSB-012]` Multi-company isolation: updating Company A to `failed` leaves Company B check `passed`, `is_valid=true`, and comment untouched.

### `contractor-security-checks.negative.api.spec.ts`

- `[API-CSB-007]` Data-driven invalid `POST` payloads return `400` without creating a record.
- `[API-CSB-008]` Data-driven invalid `PATCH` payloads return `400`/`404` without mutating the record.
- `[API-CSB-009]` RBAC/BOLA matrix: `anon` → `401`, `contractor`/`hr` → `403` on `GET`/`POST`/`PATCH`.
- `[API-CSB-010]` `DELETE /security-checks/{check_id}/` returns `405` and keeps the record.
- `[API-CSB-011]` Duplicate `POST` for same `(contractor, client)` performs idempotent upsert (`HTTP 200`), preserving `id` without creating a duplicate card.
- `[API-CSB-013]` Cross-contractor BOLA: `PATCH` Contractor B URL with Contractor A's `check_id` returns `404` without mutating Contractor A's check.
