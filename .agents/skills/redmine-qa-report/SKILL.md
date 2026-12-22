---
name: redmine-qa-report
description: Publish a PM-friendly QA report comment to a Redmine issue, attach demo videos (or fallback screenshots) from TaskVideo/<issue-id>/, and update status/assignee (e.g. Katerina Igolkina, PM, user_id=87) strictly after explicit user confirmation. Use whenever a task is verified/completed and ready to report in Redmine.
---

# Redmine QA Report (`redmine-qa-report`)

Standard post-verification reporting workflow for APPDS tasks in Redmine.

## Canonical Redmine Reference (DoSpravy - Marketplace)

- **PM Assignee (suggested when task passes/completes):** `Katerina Igolkina` (`assigned_to_id = 87`, `--assign-pm`)
- **QA Time Tracking Activity:** `QA` (`activity_id = 13`, default for `--hours <float>`)
- **Common QA Statuses:**
  - `8` — `QA`
  - `9` — `Ready for Stage` (typical after QA passes on `dev`)
  - `10` — `Stage`
  - `11` — `Ready for Prod` (typical after QA passes on `staging`)
  - `16` — `On Prod`
  - `4` — `Reopened` (if blocking bugs found)
  - `5` — `Closed`

> **Hard Safety Rule:** NEVER change Redmine status or reassign an issue automatically without explicit user confirmation, so the user never loses visibility of a ticket. Always inspect `allowed_statuses` via `--inspect` first, then ask.

## Step-by-Step Workflow

### Step 1 — Inspect Issue & Discover Media (`TaskVideo/<id>/`)

Run:
```bash
node .agents/skills/redmine-qa-report/scripts/post-redmine-qa-report.mjs --inspect <issue-id>
```

Inspect the JSON output:
- `current_status`, `assigned_to`, and `allowed_statuses` (exact valid transitions for this ticket)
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

### Step 3 — Mandatory Confirmation of Status, Assignee & Spent Time (NEVER Auto-Mutate)

Before running `--post`, ALWAYS ask the user (via `ask_question` with three questions, unless the user already explicitly stated them in their request):
1. **Target status:** list the live `allowed_statuses` from Step 1 (putting the environment-appropriate default first as `(Recommended)` — e.g. `Ready for Stage` for `dev`, `Ready for Prod` for `staging`) plus `Залишити поточний статус без змін`.
2. **Target assignee:** list:
   - `Katerina Igolkina (PM, id=87)` (put `(Recommended)` when task passed QA)
   - `Залишити поточного виконавця без змін` (show current assignee from `--inspect`)
   - `Вказати іншого виконавця`
3. **Spent time (`--hours`, activity `QA` `id=13`):** ask how many hours to log on the ticket (e.g. `0.5 год`, `1 год`, `1.5 год`, `2 год`, `Не логувати час` — user can also enter a custom number via Other).

Do NOT modify `status_id`, `assigned_to_id`, or log time until the user explicitly confirms.

### Step 4 — Post Comment, Attachments, Status, Assignee & Time Entry

Save the drafted note to a temporary scratch file and run `--post` with ONLY the confirmed flags:
```bash
node .agents/skills/redmine-qa-report/scripts/post-redmine-qa-report.mjs --post <issue-id> \
  --notes-file <temp-notes-path> \
  [--status-id <confirmed-status-id>] \
  [--assign-pm | --assigned-to-id <confirmed-user-id>] \
  [--hours <confirmed-hours> --activity-id 13] \
  [--attach TaskVideo/<issue-id>/<file>]
```
*(Omit `--status-id` if leaving status unchanged; omit `--assign-pm` / `--assigned-to-id` if leaving assignee unchanged; omit `--hours` if not logging time; or use `--log-time <issue-id> --hours <float>` standalone.)*

### Step 5 — Report Back Concisely

Reply in **1–2 brief Ukrainian sentences** with the clickable Redmine link, updated (or unchanged) status, assignee, and list of attached files. Never print or log `REDMINE_API_KEY`.
