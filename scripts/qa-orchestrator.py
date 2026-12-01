"""
APPDS Zero-Trust QA Orchestrator (for Antigravity `run_workflow`).

Enforces a 4-phase mechanical pipeline:
  Phase 0A: Deterministic OpenAPI cache freshness check (auto-refreshes stale Swagger via `api:sync -- --refresh`).
  Phase 0B: Pre-flight Grounding & Hypothesis Critic (verifies endpoints, fields, docs via Context7/MCP/OpenAPI/Redmine
            BEFORE writing any code; aborts immediately on NO_GO / invalid hypothesis).
  Phase 1:  Author (`admin-api-qa` or `mobile-qa`) implements the verified plan.
  Phase 2:  Deterministic Code Gate (Python runs `registry:sync`, `wiki:sync`, `verify`, `test:infra` via `subprocess.run`).
  Phase 3:  Independent Adversarial `qa-reviewer` (fresh context, inspects real `git diff` + verified facts).

Only exits green when Phase 0B says GO, Phase 2 exits 0, and Phase 3 returns PASS with zero blockers.

Invoke via `run_workflow`:
  ScriptPath="/Users/oleg/AQA/APPDS/scripts/qa-orchestrator.py"
  Args={
    "task": "Fix ...",
    "author": "admin-api-qa",          # or "mobile-qa"
    "max_rounds": 3,
    "extra_test_cmd": "",              # optional targeted spec command
    "refresh_openapi": True,           # auto-refresh OpenAPI cache if older than openapi_max_age_hours
    "openapi_max_age_hours": 24,
    "use_perplexity": False,           # set True for architectural/hard problems to benchmark industry patterns via Perplexity
    "perplexity_topic": "",            # optional anonymized topic for `npm run research:benchmark` (auto-runs in Phase 0A)
    "skip_grounding": False            # set True only for trivial mechanical edits
  }
"""

import json
import os
import subprocess
import time
from pathlib import Path
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    args: dict[str, Any]

    def log(*values: object) -> None: ...
    def phase(name: str) -> None: ...
    def agent(
        prompt: str | None = None,
        schema: dict[str, Any] | str | None = None,
        role: str | None = None,
        type_name: str = "self",
        workspace: str = "inherit",
        model: str | None = None,
    ) -> Any: ...


task = args.get("task", "").strip()
if not task:
    raise ValueError("Missing required Args['task'] describing the QA change to implement and verify.")

# Auto-detect mode from prompt prefix: "feat ..." -> lite, "task ..." (or default) -> full
raw_mode = str(args.get("mode", "")).strip().lower()
if raw_mode in ("full", "lite"):
    mode = raw_mode
elif task.lower().startswith("feat ") or task.lower().startswith("feat:"):
    mode = "lite"
else:
    mode = "full"

author_type = args.get("author", "admin-api-qa")
max_rounds = int(args.get("max_rounds", 1 if mode == "lite" else 3))
extra_test_cmd = args.get("extra_test_cmd", "").strip()
refresh_openapi = bool(args.get("refresh_openapi", mode == "full"))
openapi_max_age_hours = float(args.get("openapi_max_age_hours", 24))
use_perplexity = bool(args.get("use_perplexity", False))
perplexity_topic = args.get("perplexity_topic", "").strip()
skip_grounding = bool(args.get("skip_grounding", mode == "lite"))
skip_review = bool(args.get("skip_review", mode == "lite"))
log(f"Orchestrator mode={mode.upper()} (skip_grounding={skip_grounding}, skip_review={skip_review}, max_rounds={max_rounds})")

GROUNDING_SCHEMA = {
    "type": "object",
    "properties": {
        "decision": {"type": "string", "enum": ["GO", "NO_GO"]},
        "hypothesis_valid": {"type": "boolean"},
        "verified_facts": {"type": "array", "items": {"type": "string"}},
        "acceptance_criteria": {"type": "array", "items": {"type": "string"}},
        "chosen_approach": {"type": "string"},
        "risks_or_gaps": {"type": "array", "items": {"type": "string"}},
    },
    "required": [
        "decision",
        "hypothesis_valid",
        "verified_facts",
        "acceptance_criteria",
        "chosen_approach",
        "risks_or_gaps",
    ],
}

AUTHOR_SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {"type": "string"},
        "changed_files": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["summary", "changed_files"],
}

REVIEW_SCHEMA = {
    "type": "object",
    "properties": {
        "verdict": {"type": "string", "enum": ["PASS", "FAIL"]},
        "blockers": {"type": "array", "items": {"type": "string"}},
        "notes": {"type": "string"},
    },
    "required": ["verdict", "blockers", "notes"],
}


def run_shell(cmd: str) -> tuple[int, str]:
    proc = subprocess.run(cmd, shell=True, capture_output=True, text=True, timeout=300)
    combined = (proc.stdout or "") + ("\n" + proc.stderr if proc.stderr else "")
    return proc.returncode, combined[-8000:]


def check_openapi_freshness() -> str:
    caches = [
        ("DS", Path("docs/api/.cache/ds-openapi.json")),
        ("DSB", Path("docs/api/.cache/dsb-openapi.json")),
    ]
    stale_reasons: list[str] = []
    fresh_notes: list[str] = []
    for label, spec_path in caches:
        if spec_path.exists():
            age_hours = (time.time() - os.path.getmtime(spec_path)) / 3600.0
            if age_hours <= openapi_max_age_hours:
                fresh_notes.append(f"{label} fresh ({age_hours:.1f}h)")
            else:
                stale_reasons.append(f"{label} stale ({age_hours:.1f}h > {openapi_max_age_hours:.0f}h)")
        else:
            stale_reasons.append(f"{label} missing")

    if not stale_reasons:
        return f"OpenAPI caches fresh: {', '.join(fresh_notes)}."

    reason = "; ".join(stale_reasons)
    if not refresh_openapi:
        return f"WARNING: OpenAPI cache {reason} (refresh_openapi=False)."

    rc, out = run_shell("npm run api:sync -- --refresh")
    if rc == 0:
        return f"OpenAPI caches refreshed via `npm run api:sync -- --refresh` (was {reason})."
    return f"WARNING: OpenAPI cache {reason} and refresh failed (exit={rc}): {out[-400:]}"


def get_workspace_diff() -> str:
    _, status = run_shell("git status --short")
    _, diff = run_shell("git diff")
    return f"=== GIT STATUS ===\n{status}\n\n=== GIT DIFF (truncated to 24KB) ===\n{diff[:24000]}"


# ── Phase 0: Pre-flight Grounding & Hypothesis Verification ──────────────────
phase("Phase 0 — Grounding & Hypothesis Check")
openapi_status = check_openapi_freshness()
log(openapi_status)

perplexity_benchmark = ""
if use_perplexity and perplexity_topic:
    rc_pplx, pplx_out = run_shell(f'npm run research:benchmark -- {json.dumps(perplexity_topic)}')
    if rc_pplx == 0:
        perplexity_benchmark = f"\n=== PERPLEXITY INDUSTRY BENCHMARK ===\n{pplx_out[:4000]}\n"
        log("Perplexity industry benchmark completed via `npm run research:benchmark`.")
    else:
        log(f"WARNING: Perplexity benchmark failed (exit={rc_pplx}): {pplx_out[-300:]}")

grounded_context = ""
if not skip_grounding:
    perplexity_instruction = (
        "5. Industry benchmark (Perplexity enabled): review the Perplexity benchmark below (or call `perplexity_reason` / "
        "`npm run research:benchmark -- \"<anonymized problem>\"` if not yet run). NEVER include company names, internal URLs, "
        "tokens, phones, or Redmine IDs in external queries.\n"
        if use_perplexity
        else "5. Perplexity benchmark is optional (skip for routine tasks; use `context7` for library syntax).\n"
    )
    grounding = await agent(
        prompt=(
            "You are a READ-ONLY Pre-Flight Grounding & Hypothesis Critic. DO NOT edit any files.\n"
            "Verify whether the task hypothesis and chosen approach are grounded in REAL, up-to-date facts:\n"
            "1. For API endpoints/fields: run `npm run api:lookup -- <keyword> [--product=ds|dsb]` or inspect "
            "`docs/api/.cache/{ds,dsb}-openapi.json` and `shared/api/{ds,dsb,common}/*`. Never guess field names or status codes.\n"
            "2. For library/framework APIs (Playwright, WDIO, Zod, Appium): verify syntax via `context7` MCP "
            "(`resolve-library-id` + `query-docs`); use `playwright`/`responsively` MCP for live Web DOM/viewport checks "
            "and `headroom` MCP for large logs/JSON (configured in `.agents/mcp_config.json`).\n"
            "3. For Redmine/GitHub/Sentry/DB references in the task: inspect the live source via the relevant skill or MCP.\n"
            "4. Check `.agents/rules/coding-guardrails.md`, `docs/repo-map.md`, and `docs/adr/ADR-001-data-driven-catalogs.md` "
            "(Rule of Three: 3+ similar entities MUST use a typed Single Source of Truth catalog, never hardcoded inline in specs).\n"
            f"{perplexity_instruction}"
            "Return `decision: 'NO_GO'` (and `hypothesis_valid: false`) if the task assumes non-existent endpoints/fields, "
            "conflicts with live contracts, or is missing critical requirements.\n\n"
            f"OpenAPI cache status: {openapi_status}\n"
            f"{perplexity_benchmark}\n"
            f"Task:\n{task}"
        ),
        schema=GROUNDING_SCHEMA,
        role="Grounding & Hypothesis Critic",
        type_name="self",
    )
    log(
        f"Grounding decision: {grounding['decision']} | hypothesis_valid={grounding['hypothesis_valid']} "
        f"| facts={len(grounding['verified_facts'])} | risks={len(grounding['risks_or_gaps'])}"
    )
    if grounding["decision"] != "GO" or not grounding["hypothesis_valid"]:
        raise RuntimeError(
            "PRE-FLIGHT GROUNDING BLOCKED (NO_GO). Hypothesis/approach failed verification:\n"
            + json.dumps(grounding, ensure_ascii=False, indent=2)
        )
    facts_block = "\n".join(f"- {f}" for f in grounding["verified_facts"])
    ac_block = "\n".join(f"- {ac}" for ac in grounding["acceptance_criteria"]) or "- (none)"
    risks_block = "\n".join(f"- {r}" for r in grounding["risks_or_gaps"]) or "- (none)"
    grounded_context = (
        f"=== VERIFIED PRE-FLIGHT FACTS (DO NOT CONTRADICT) ===\n{facts_block}\n\n"
        f"=== MANDATORY ACCEPTANCE CRITERIA MATRIX (100% MUST BE TESTED) ===\n{ac_block}\n\n"
        f"=== APPROVED APPROACH ===\n{grounding['chosen_approach']}\n\n"
        f"=== KNOWN RISKS TO GUARD AGAINST ===\n{risks_block}\n"
    )

# ── Phases 1–3: Author -> Deterministic Code Gate -> Adversarial Reviewer ────
author = agent(
    prompt=(
        "You are an APPDS QA engineer. Follow `.agents/rules/mobile-aqa.md` and "
        "`.agents/rules/coding-guardrails.md` strictly, keeping strict product separation under "
        "`tests/{api,e2e,mobile,web}/{ds,dsb}/` and `shared/api/{ds,dsb,common}/`. Never weaken assertions, never add "
        "silent UI->API fallbacks, never invent unverified API fields, never write vacuous "
        "empty-loop assertions (always assert rows.length > 0 and at least one non-placeholder "
        "value), never put raw selectors or XPath in Web specs, never hardcode static year "
        "boundaries, and keep feature READMEs 100% synced with actual tags and assertions."
    ),
    role=f"Author ({author_type})",
    type_name=author_type,
)

feedback = ""
final_result = None

for round_num in range(1, max_rounds + 1):
    phase(f"Round {round_num}/{max_rounds} — Author")
    author_prompt = (
        f"Task:\n{task}\n\n{grounded_context}\nImplement the changes cleanly."
        if round_num == 1
        else f"Previous verification FAILED. Fix every issue below without weakening tests:\n\n{feedback}"
    )
    author_out = await author(author_prompt, AUTHOR_SCHEMA)
    log(f"Author summary: {author_out['summary']}")

    phase(f"Round {round_num}/{max_rounds} — Deterministic Code Gate")
    gate_cmd = (
        "npm run registry:sync && npm run wiki:sync && npm run repo:map "
        "&& npm run verify && node .agents/skills/zero-trust-review/scripts/verify-diff.mjs && npm run test:infra"
    )
    if extra_test_cmd:
        gate_cmd = f"{gate_cmd} && {extra_test_cmd}"
    rc, gate_output = run_shell(gate_cmd)
    if rc != 0:
        log(f"Code Gate FAILED (exit={rc}). Sending errors back to Author.")
        feedback = f"DETERMINISTIC CODE GATE FAILED (exit={rc}):\n{gate_output}"
        continue
    log("Code Gate PASSED (verify + audit:tests + verify-diff + test:infra).")

    if skip_review:
        log("LITE mode: skipping adversarial qa-reviewer after passing deterministic Code Gate.")
        final_result = {
            "status": "PASSED",
            "mode": mode,
            "rounds": round_num,
            "openapi_status": openapi_status,
            "author_summary": author_out["summary"],
            "changed_files": author_out["changed_files"],
            "reviewer_notes": "Skipped in LITE (feat) mode after passing Code Gate.",
        }
        break

    phase(f"Round {round_num}/{max_rounds} — Adversarial Independent Review")
    diff_snapshot = get_workspace_diff()
    review = await agent(
        prompt=(
            "You are a strict adversarial QA reviewer with ZERO trust in the author. "
            "Read `.agents/rules/coding-guardrails.md` and inspect the real git diff below. "
            "Fail the review (`verdict: 'FAIL'`) if you spot ANY of the following:\n"
            "1. Untested requirement from the Mandatory Acceptance Criteria Matrix (including HTTP GET/POST, "
            "filters like search/ordering/client[], Excel cell formats, UI ranking on all blocks, or regression items).\n"
            "2. False-positive or vacuous assertions: accepting 200 in negative validation tests, `<= 1` instead of "
            "exact `toHaveLength(1)` on filtered non-empty data, row loops without `rows.length > 0`, or "
            "`if (val !== '—')` skipping all regex checks when every row is a placeholder.\n"
            "3. Web locator violations: raw `page.*` selectors in `*.spec.ts`, XPath (`xpath=`), unscoped `.ant-table-body` "
            "row locators, or unpolled `setViewportSize` layout reads.\n"
            "4. Weak contracts/security: all-optional Zod schemas, missing `assertNoServerInfoLeak` on 401/403 "
            "(including binary/export endpoints), hardcoded static year dates, or `@smoke` over-applied to heavy suites.\n"
            "5. Stale/contradictory README.md or active plan descriptions vs actual spec tags/assertions.\n\n"
            f"Original Task:\n{task}\n\n{grounded_context}\n{diff_snapshot}"
        ),
        schema=REVIEW_SCHEMA,
        role=f"Adversarial Reviewer (R{round_num})",
        type_name="qa-reviewer",
    )
    log(f"Reviewer verdict: {review['verdict']} | blockers={len(review['blockers'])}")

    if review["verdict"] == "PASS" and len(review["blockers"]) == 0:
        final_result = {
            "status": "PASSED",
            "rounds": round_num,
            "openapi_status": openapi_status,
            "author_summary": author_out["summary"],
            "changed_files": author_out["changed_files"],
            "reviewer_notes": review["notes"],
        }
        break

    feedback = "ADVERSARIAL REVIEW FAILED. Resolve ALL blockers:\n" + "\n".join(
        f"- {b}" for b in review["blockers"]
    )

del author

if not final_result:
    raise RuntimeError(f"Zero-trust QA pipeline failed after {max_rounds} rounds. Last feedback:\n{feedback}")

print(json.dumps(final_result, ensure_ascii=False, indent=2))
