---
name: token-efficiency
description: Token-reduction and context-compression discipline for APPDS agents. Use when navigating the codebase, inspecting iOS XML dumps, running verbose test suites, or processing large logs, JSON payloads, or Redmine threads.
---

# Token Efficiency & Context Compression (APPDS)

Prevent context bloat and token waste across multi-step QA sessions without losing debugging precision.

## 5 Core Rules

### 1. Navigate via AST Repo Map First (`docs/repo-map.md`)
- Before scanning 10+ files in `shared/` or `screens/`/`pages/`, read `docs/repo-map.md` (regenerate with `npm run repo:map` if files changed).
- Open only the exact file and line range you need.

### 2. Always Read Compact iOS Dumps (`*.compact.txt`), Not Raw XML
- `npm run dump:ds` and `npm run dump:dsb` automatically save `<name>.compact.txt` alongside the raw `.xml` (~75–85% fewer tokens by stripping `visible="false"`, geometry, and empty wrappers).
- For any existing raw dump, run `npm run dump:compress -- dumps/<file>.xml` and read the `.compact.txt` file first. Only open the raw `.xml` if a specific hidden/geometry attribute is needed.

### 3. Use Failure-Only Compact Test Runs (`npm run run:compact`)
- When running noisy suites (`test:api`, `verify`, `eslint`), wrap them with `npm run run:compact -- <cmd>`:
  - On **PASS**: prints 3–5 summary lines instead of hundreds of stdout lines.
  - On **FAIL**: preserves `Expected/Received` diffs, errors, and top stack frames while saving the full raw output to `logs/compact-last.log`.

### 4. Compress Large Payloads via `headroom` MCP
- For large API JSON responses, Proxyman/Appium logs, or long Redmine comment threads (> 300 lines), call `headroom` MCP (`headroom_compress`) instead of pasting raw dumps into context.
- If a specific detail is needed later, fetch only that slice via `headroom_retrieve`.

### 5. Offload Heavy Exploration & Compact Long Sessions
- Delegate broad codebase/log searches to the `research` subagent (isolated context) so raw search output never bloats the main conversation.
- Use `npm run api:lookup -- <keyword>` instead of reading full OpenAPI JSON specs.
- In long multi-feature sessions, recommend `/compact` to free context once a milestone is done.
