---
name: demo-mag
description: Create or tear down the AQTEST demo store structure (store at Миколаїв, Соборна, 199, HR manager, supervisor, category prices, and linked contractors with target specialties) on a specified environment (dev, staging, or prod).
---

# Demo Store Provisioning (`demo-mag`)

Use this skill whenever the user runs `/demo-mag` or asks to create or tear down the `AQTEST` store with HR manager, supervisor, and linked contractors.

## Step 1 — Resolve Target Environment

1. Identify the target environment from the user's message: **`dev`**, **`staging`**, or **`prod`**.
2. **If no environment was provided**, ask the user concisely which environment to target (`dev`, `staging`, or `prod`) and **STOP** until they answer.

## Step 2 — Run Provisioning or Teardown

- **Create / ensure store, HR, supervisor, category prices, and linked contractors:**
  ```bash
  npm run demo:mag -- --env=<dev|staging|prod>
  ```
- **Custom store name or address (optional):**
  ```bash
  npm run demo:mag -- --env=<dev|staging|prod> --name=AQTEST --city=Миколаїв --street=Соборна --house=199
  ```
- **Teardown (delete HR/supervisor contacts and soft-delete the store):**
  ```bash
  npm run demo:mag -- --env=<dev|staging|prod> --teardown
  ```

## Step 3 — Report Results

Summarize concisely for the user:
- Target environment (`dev` / `staging` / `prod`)
- Store name & ID (`AQTEST`)
- HR (`DSB_FORA_HR_PHONE`), Supervisor (`DSB_FORA_SUPERVISOR_PHONE`), and linked contractors (`DSB_CONTRACTOR_1_PHONE`, `DSB_CONTRACTOR_2_PHONE`) with their configured specialties
- Reminder that `.env.<env>` holds the credentials (never print passwords/tokens in chat).
