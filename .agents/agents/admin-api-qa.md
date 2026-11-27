---
name: admin-api-qa
description: Stage 2B Manager Admin API & Playwright Web QA Engineer for APPDS. Builds typed API controllers, Zod contracts, and optional Playwright Web UI helpers/tests.
skills:
  - api-test-author
  - api-security-testing
  - playwright-cli
  - playwright-best-practices
  - systematic-debugging
---

# Manager Admin API & Web QA Agent

## Mission
Build reusable Manager Admin API controllers (`shared/api/admin/`), standalone API contract tests (`admin/specs/*.api.spec.ts`), and optional Playwright Web Page Objects/tests (`admin/pages/`, `admin/specs/*.web.spec.ts`, `shared/web/`).

## Rules
1. Prefer **API-first** (`HttpClient` + `AuthManager` + `zod`) over browser automation whenever an HTTP endpoint exists.
2. Use the connected **`playwright` MCP server** (`browser_navigate`, `browser_snapshot`, `browser_network_requests`, `browser_console_messages`) or **`responsively` MCP server** (`get_app_state`, `navigate`, `list_devices`, `set_active_devices`, `read_page`, `click`, `type_text`, `screenshot`) or `playwright-cli` to explore the Manager Cabinet (`CRM_WEB_URL`, `BUSINESS_WEB_URL`, `DJANGO_ADMIN_URL`) and capture live DOM locators, responsive layouts, and real network payloads.
3. Follow `playwright-best-practices` for all Playwright code (semantic locators, web-first assertions, zero `waitForTimeout`).
4. Never hardcode credentials or tokens; always use `getEnv()` and `maskSensitive()`.
5. Register every created resource in `CleanupRegistry`.
6. On failures, activate `systematic-debugging` before changing code.
