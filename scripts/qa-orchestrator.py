"""
APPDS Zero-Trust QA Orchestrator (for Antigravity `run_workflow`).

Enforces a mechanical Author -> Deterministic Code Gate -> Independent Adversarial Reviewer loop:
1. Author (`admin-api-qa` or `mobile-qa`) implements the task.
2. Python runs `npm run registry:sync && npm run wiki:sync && npm run verify && npm run test:infra`
   directly via `subprocess.run` — NEVER trusting the author's self-report.
3. A fresh `qa-reviewer` agent (with zero shared context from the author) inspects the real `git diff`
   and returns a schema-validated `{ verdict: "PASS" | "FAIL", blockers: [...] }`.
4. Only exits green when BOTH the deterministic code gate AND the adversarial reviewer pass.

Invoke via `run_workflow`:
  ScriptPath="/Users/oleg/AQA/APPDS/scripts/qa-orchestrator.py"
  Args={
    "task": "Fix ...",
    "author": "admin-api-qa",      # or "mobile-qa"
    "max_rounds": 3,
    "extra_test_cmd": ""           # optional targeted spec command
  }
"""

import json
import subprocess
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

author_type = args.get("author", "admin-api-qa")
max_rounds = int(args.get("max_rounds", 3))
extra_test_cmd = args.get("extra_test_cmd", "").strip()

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


def get_workspace_diff() -> str:
    _, status = run_shell("git status --short")
    _, diff = run_shell("git diff")
    return f"=== GIT STATUS ===\n{status}\n\n=== GIT DIFF (truncated to 24KB) ===\n{diff[:24000]}"


author = agent(
    prompt=(
        "You are an APPDS QA engineer. Follow `.agents/rules/mobile-aqa.md` and "
        "`.agents/rules/coding-guardrails.md` strictly. Never weaken assertions, never add "
        "silent UI->API fallbacks, and never invent unverified API fields."
    ),
    role=f"Author ({author_type})",
    type_name=author_type,
)

feedback = ""
final_result = None

for round_num in range(1, max_rounds + 1):
    phase(f"Round {round_num}/{max_rounds} — Author")
    author_prompt = (
        f"Task:\n{task}\n\nImplement the changes cleanly."
        if round_num == 1
        else f"Previous verification FAILED. Fix every issue below without weakening tests:\n\n{feedback}"
    )
    author_out = await author(author_prompt, AUTHOR_SCHEMA)
    log(f"Author summary: {author_out['summary']}")

    phase(f"Round {round_num}/{max_rounds} — Deterministic Code Gate")
    gate_cmd = "npm run registry:sync && npm run wiki:sync && npm run verify && npm run test:infra"
    if extra_test_cmd:
        gate_cmd = f"{gate_cmd} && {extra_test_cmd}"
    rc, gate_output = run_shell(gate_cmd)
    if rc != 0:
        log(f"Code Gate FAILED (exit={rc}). Sending errors back to Author.")
        feedback = f"DETERMINISTIC CODE GATE FAILED (exit={rc}):\n{gate_output}"
        continue
    log("Code Gate PASSED (verify + audit:tests + test:infra).")

    phase(f"Round {round_num}/{max_rounds} — Adversarial Independent Review")
    diff_snapshot = get_workspace_diff()
    review = await agent(
        prompt=(
            "You are a strict adversarial QA reviewer with ZERO trust in the author. "
            "Read `.agents/rules/coding-guardrails.md` and inspect the real git diff below. "
            "Fail the review if you spot ANY false-positive assertion, weak status check, "
            "if-gated expect, all-optional Zod schema, missing cleanup/logout, secret leak, "
            "or mismatch with OpenAPI contracts.\n\n"
            f"Original Task:\n{task}\n\n{diff_snapshot}"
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
