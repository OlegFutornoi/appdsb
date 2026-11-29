---
name: cleanup-test-data
description: Delete test contractors (slots 2 & 3 or explicit phone) and clean up all their shifts and tracked test orders on a specified environment (dev or staging). Strictly blocks prod and protects DS_CONTRACTOR_PHONE.
---

# APPDS Test Data Cleanup (`cleanup-test-data`)

Use this skill whenever the user asks to delete test contractors, clean up shifts/orders, or reset test accounts on `dev` or `staging`.

## Step 1 — Resolve Target Environment (Mandatory)

1. Identify the target environment from the user's message: **`dev`** or **`staging`**.
2. **If no environment was provided**, ask the user concisely which environment to clean (`dev` or `staging`) and **STOP** until they answer.
3. **Production Safety Gate:** NEVER run cleanup against `prod`. If the user asks for `prod`, refuse and explain that `prod` cleanup is strictly blocked.
4. **Protected Account:** `DS_CONTRACTOR_PHONE` (slot 1, reserved for prod-safe auth tests) is automatically skipped and must NEVER be deleted.

## Step 2 — Run Cleanup Command

Choose the right flags based on the user's request:

- **Standard full cleanup (Contractors 2 & 3 + ALL orders of our HR test company `AQATEST` physically hard-deleted via Django Admin when configured, else CRM soft-delete):**
  ```bash
  npm run cleanup:data -- --env=<dev|staging>
  ```
- **Soft-delete only (skip Django Admin physical delete):**
  ```bash
  npm run cleanup:data -- --env=<dev|staging> --soft-only
  ```
- **Test company orders only (even when contractors are already deleted):**
  ```bash
  npm run cleanup:data -- --env=<dev|staging> --contractors=none
  ```
- **Preview only (Dry Run — no mutations):**
  ```bash
  npm run cleanup:data -- --env=<dev|staging> --dry-run
  ```
- **Specific contractor slot only (e.g. only Contractor 2):**
  ```bash
  npm run cleanup:data -- --env=<dev|staging> --contractors=2
  ```
- **Specific explicit phone number (plus its orders):**
  ```bash
  npm run cleanup:data -- --env=<dev|staging> --contractors=none --phone=+380XXXXXXXXX
  ```
- **Contractors only (keep orders untouched):**
  ```bash
  npm run cleanup:data -- --env=<dev|staging> --no-orders
  ```

## Step 3 — Report Results

Summarize concisely for the user:
- Target environment (`dev` / `staging`)
- Contractors deleted (count + phone/slot, or skipped if already absent)
- Orders/shifts cleaned (`deleted` / `archived` count)
- Any warnings if an order/contractor could not be removed
