---
name: redmine-qa-report
description: Publish a PM-friendly QA report comment to a Redmine issue, attach demo videos (or fallback screenshots) from TaskVideo/<issue-id>/, update the issue status, and assign completed tasks to Katerina Igolkina (PM, user_id=87). Use whenever a task is verified/completed and ready to report in Redmine.
---

# Redmine QA Report (`redmine-qa-report`)

Standard post-verification reporting workflow for APPDS tasks in Redmine.

## Canonical Redmine Reference (DoSpravy - Marketplace)

- **PM Assignee (when task passes/completes):** `Katerina Igolkina` (`assigned_to_id = 87`, `--assign-pm`)
- **Common QA Statuses:**
  - `8` — `QA`
  - `9` — `Ready for Stage` (default after QA passes on `dev`)
  - `10` — `Stage`
  - `11` — `Ready for Prod` (default after QA passes on `staging`)
  - `16` — `On Prod`
  - `4` — `Reopened` (if blocking bugs found)
  - `5` — `Closed`

> Always verify exact `allowed_statuses` for the specific ticket via `--inspect` before changing status.

## Step-by-Step Workflow

### Step 1 — Inspect Issue & Discover Media (`TaskVideo/<id>/`)

Run:
```bash
node .agents/skills/redmine-qa-report/scripts/post-redmine-qa-report.mjs --inspect <issue-id>
```

Inspect the JSON output:
- `current_status` and `allowed_statuses` (exact valid transitions for this ticket)
- `media.videos` and `media.screenshots` in `TaskVideo/<issue-id>/`
  - **Frontend / Full-Stack tasks:** attach `.mp4` video(s) from `media.recommended` (fallback to `.webm` if no `.mp4`; fallback to `media.screenshots` ONLY if no video exists).
  - **Backend-only tasks:** no media attachment required unless explicitly present in `TaskVideo/<issue-id>/`.

### Step 2 — Draft PM-Friendly Ukrainian Comment

Write a concise, clear summary in **Ukrainian** aimed at the Product Manager (avoid raw stack traces, internal class names, or low-level code jargon):
1. **Tested Environment (Mandatory first line):** explicitly state **«Протестовано на Dev»** or **«Протестовано на Staging»** (and mention attached demo video/screenshots if FE).
2. **What was verified (plain business language):**
   - Core positive flows & acceptance criteria verified.
   - Negative, boundary, and role/access checks verified.
   - Key regression checks (if applicable).
3. **Notes / Caveats (only if relevant):** mention any deferred items or non-blocking remarks concisely.

### Step 3 — Confirm Target Status (If Not Already Specified)

- If the user already specified the target status, use it directly (verifying it is in `allowed_statuses`).
- Otherwise, ask the user briefly (via `ask_question` using the live `allowed_statuses` from Step 1, recommending `Ready for Stage` for `dev` or `Ready for Prod` for `staging`, plus `Reopened` or `Leave status unchanged`).
- **Auto-Assign PM Rule:** Whenever the chosen status marks QA as completed/passed (`Ready for Stage (9)`, `Ready for Prod (11)`, `On Prod (16)`, `Closed (5)`), ALWAYS pass `--assign-pm` (`assigned_to_id = 87`, Katerina Igolkina).

### Step 4 — Post Comment, Attachments, Status & Assignee

Save the drafted note to a temporary scratch file and run:
```bash
node .agents/skills/redmine-qa-report/scripts/post-redmine-qa-report.mjs --post <issue-id> \
  --notes-file <temp-notes-path> \
  --status-id <chosen-status-id> \
  --assign-pm \
  --attach TaskVideo/<issue-id>/<file>
```
*(Omit `--status-id` if leaving status unchanged; omit `--assign-pm` if reopening/blocking; repeat `--attach` for multiple files.)*

### Step 5 — Report Back Concisely

Reply in **1–2 brief Ukrainian sentences** with the clickable Redmine link, updated status, assignee, and list of attached files. Never print or log `REDMINE_API_KEY`.
