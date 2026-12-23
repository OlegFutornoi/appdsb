import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import {
    REPO_ROOT,
    type AffectedSelectionJson,
    type OrchestratorMetricsJson,
    type GcHygieneJson,
} from '@tests/api/infra/support/orchestrator-v2.positive.api.support.js';

test.describe('Infra — Enterprise Orchestrator v2 Harness Invariants @ds_api @smoke @positive @prod_safe', () => {
    test('[API-INFRA-008] Heuristic selector maps changed API/Web specs to dev/staging commands with --repeat-each and blocks prod', () => {
        const tmpEnvDir = fs.mkdtempSync(path.join(os.tmpdir(), 'appds-env-fixture-'));
        try {
            fs.writeFileSync(path.join(tmpEnvDir, '.env.dev'), 'TEST_ENV=dev\n', 'utf8');
            fs.writeFileSync(path.join(tmpEnvDir, '.env.staging'), 'TEST_ENV=staging\n', 'utf8');

            const res = spawnSync(
                'node',
                [
                    'scripts/select-affected-tests.mjs',
                    '--env=dev',
                    `--env-dir=${tmpEnvDir}`,
                    '--repeat-each=2',
                    '--files=tests/api/ds/orders/orders.positive.api.spec.ts,tests/web/dsb/hr/specs/dashboard/dashboard.positive.web.spec.ts',
                    '--json',
                ],
                { cwd: REPO_ROOT, encoding: 'utf8', timeout: 15_000 }
            );
            expect(res.status, res.stderr).toBe(0);

            const parsed = JSON.parse(res.stdout) as AffectedSelectionJson;
            expect(parsed.env).toBe('dev');
            expect(parsed.repeatEach).toBe(2);
            expect(parsed.skipped).toHaveLength(0);

            const nonInfraCommands = parsed.commands.filter((c) => c.group === 'api' || c.group === 'hr');
            expect(nonInfraCommands).toHaveLength(2);
            for (const c of nonInfraCommands) {
                expect(c.cmd).toContain('TEST_ENV=dev');
                expect(c.cmd).toContain('--repeat-each=2');
            }

            // Staging must automatically exclude @mutating tests
            const stagingRes = spawnSync(
                'node',
                [
                    'scripts/select-affected-tests.mjs',
                    '--env=staging',
                    `--env-dir=${tmpEnvDir}`,
                    '--files=tests/api/ds/orders/orders.positive.api.spec.ts',
                    '--json',
                ],
                { cwd: REPO_ROOT, encoding: 'utf8', timeout: 15_000 }
            );
            expect(stagingRes.status, stagingRes.stderr).toBe(0);
            const stagingParsed = JSON.parse(stagingRes.stdout) as AffectedSelectionJson;
            expect(stagingParsed.commands).toHaveLength(1);
            expect(stagingParsed.commands[0]?.cmd).toContain('--grep-invert');
            expect(stagingParsed.commands[0]?.cmd).toContain('@mutating');

            // Must refuse prod execution and option-injection base refs
            const prodRes = spawnSync('node', ['scripts/select-affected-tests.mjs', '--env=prod'], {
                cwd: REPO_ROOT,
                encoding: 'utf8',
                timeout: 15_000,
            });
            expect(prodRes.status).not.toBe(0);
            expect(prodRes.stderr).toContain('SAFETY BLOCK');

            const badBaseRes = spawnSync('node', ['scripts/select-affected-tests.mjs', '--base=--exec=id'], {
                cwd: REPO_ROOT,
                encoding: 'utf8',
                timeout: 15_000,
            });
            expect(badBaseRes.status).not.toBe(0);
        } finally {
            fs.rmSync(tmpEnvDir, { recursive: true, force: true });
        }
    });

    test('[API-INFRA-009] Schema mutation gate kills 100% of mutants on repo schemas and fails on weakened schema', () => {
        const allRes = spawnSync('npx', ['tsx', 'scripts/mutation-check.ts', '--all-schemas', '--json'], {
            cwd: REPO_ROOT,
            encoding: 'utf8',
            timeout: 30_000,
        });
        expect(allRes.status, allRes.stderr).toBe(0);
        const summary = JSON.parse(allRes.stdout) as {
            schemasTested: number;
            totalMutants: number;
            survivingMutantsCount: number;
            killRatePct: number;
        };
        expect(summary.schemasTested).toBeGreaterThan(0);
        expect(summary.totalMutants).toBeGreaterThan(0);
        expect(summary.survivingMutantsCount).toBe(0);
        expect(summary.killRatePct).toBe(100);

        const tmpDir = path.join(REPO_ROOT, 'shared', 'api', '.tmp-infra-mut');
        fs.mkdirSync(tmpDir, { recursive: true });
        try {
            const weakFile = path.join(tmpDir, 'weak.schema.ts');
            fs.writeFileSync(
                weakFile,
                [
                    "import { z } from 'zod';",
                    'export const brokenContract = z.object({ a: z.string().optional() });',
                ].join('\n'),
                'utf8'
            );
            const badRes = spawnSync('npx', ['tsx', 'scripts/mutation-check.ts', weakFile], {
                cwd: REPO_ROOT,
                encoding: 'utf8',
                timeout: 20_000,
            });
            expect(badRes.status).toBe(1);
            expect(badRes.stderr).toContain('EMPTY_OBJECT');
        } finally {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        }
    });

    test('[API-INFRA-010] Telemetry metrics and closed-loop memory synthesize pass-at-1, blockers, and flake quarantine', () => {
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'appds-orch-telemetry-'));
        try {
            const ledgerFile = path.join(tmpDir, 'runs.jsonl');
            const flakeFile = path.join(tmpDir, 'flakes.json');
            const memOut = path.join(tmpDir, 'memory.json');

            const sampleRuns = [
                {
                    run_id: 'r1',
                    status: 'PASSED',
                    rounds_used: 1,
                    total_duration_ms: 12000,
                    phase_timings_ms: { 'Phase 0B — Grounding Critic': 3000 },
                    reviewer_blockers: [],
                    gate_failures: [],
                },
                {
                    run_id: 'r2',
                    status: 'CIRCUIT_BREAKER',
                    rounds_used: 2,
                    total_duration_ms: 45000,
                    phase_timings_ms: { 'Phase 0B — Grounding Critic': 4000 },
                    reviewer_blockers: ['Missing assertNoServerInfoLeak on 401 export'],
                    gate_failures: ['NO_BARE_LT_500'],
                },
            ];
            fs.writeFileSync(ledgerFile, sampleRuns.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');

            // Must match real flake-tracker.mjs schema (`runs`, NOT `history`)
            const nowIso = new Date().toISOString();
            fs.writeFileSync(
                flakeFile,
                JSON.stringify({
                    schemaVersion: 1,
                    tests: {
                        'API-DEMO-001': {
                            title: '[API-DEMO-001] sample flaky test',
                            runs: [
                                { outcome: 'flaky', durationMs: 500, ts: nowIso },
                                { outcome: 'failed', durationMs: 400, ts: nowIso },
                                { outcome: 'passed', durationMs: 300, ts: nowIso },
                            ],
                        },
                    },
                }),
                'utf8'
            );

            const metRes = spawnSync('node', ['scripts/orchestrator-metrics.mjs', `--ledger=${ledgerFile}`, '--json'], {
                cwd: REPO_ROOT,
                encoding: 'utf8',
                timeout: 15_000,
            });
            expect(metRes.status, metRes.stderr).toBe(0);
            const metrics = JSON.parse(metRes.stdout) as OrchestratorMetricsJson;
            expect(metrics.totalRuns).toBe(2);
            expect(metrics.passedCount).toBe(1);
            expect(metrics.passRatePct).toBe(50);
            expect(metrics.passAt1RatePct).toBe(50);
            expect(metrics.circuitBreakerCount).toBe(1);
            expect(metrics.topBlockers[0]?.reason).toContain('assertNoServerInfoLeak');

            const memRes = spawnSync(
                'node',
                [
                    'scripts/orchestrator-memory.mjs',
                    '--brief',
                    `--ledger=${ledgerFile}`,
                    `--flakes=${flakeFile}`,
                    `--out=${memOut}`,
                ],
                { cwd: REPO_ROOT, encoding: 'utf8', timeout: 15_000 }
            );
            expect(memRes.status, memRes.stderr).toBe(0);
            expect(memRes.stdout).toContain('assertNoServerInfoLeak');
            expect(memRes.stdout).toContain('[QUARANTINE] API-DEMO-001');
            expect(fs.existsSync(memOut)).toBe(true);
        } finally {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        }
    });

    test('[API-INFRA-011] GC hygiene scanner passes on clean repo and catches orphaned temp directories', () => {
        const cleanRes = spawnSync('node', ['scripts/gc-hygiene.mjs', '--json'], {
            cwd: REPO_ROOT,
            encoding: 'utf8',
            timeout: 15_000,
        });
        expect(cleanRes.status, cleanRes.stderr).toBe(0);
        const cleanReport = JSON.parse(cleanRes.stdout) as GcHygieneJson;
        expect(cleanReport.errorCount).toBe(0);
        expect(cleanReport.status).toBe('PASS');

        // Positive detection proof: orphan .tmp-* directory must fail gc-hygiene
        const orphanTmp = path.join(REPO_ROOT, 'tests', 'api', 'infra', '.tmp-gc-proof');
        fs.mkdirSync(orphanTmp, { recursive: true });
        try {
            const dirtyRes = spawnSync('node', ['scripts/gc-hygiene.mjs', '--json'], {
                cwd: REPO_ROOT,
                encoding: 'utf8',
                timeout: 15_000,
            });
            expect(dirtyRes.status).toBe(1);
            const dirtyReport = JSON.parse(dirtyRes.stdout) as GcHygieneJson;
            expect(dirtyReport.status).toBe('FAIL');
            expect(dirtyReport.errorCount).toBeGreaterThanOrEqual(1);
            expect(dirtyReport.findings.some((f) => f.category === 'orphan-tmp')).toBe(true);
        } finally {
            fs.rmSync(orphanTmp, { recursive: true, force: true });
        }
    });

    test('[API-INFRA-012] Offline harness eval benchmark passes 100% of adversarial gate traps', () => {
        const res = spawnSync('node', ['scripts/eval-harness.mjs', '--json'], {
            cwd: REPO_ROOT,
            encoding: 'utf8',
            timeout: 45_000,
        });
        expect(res.status, res.stdout + '\n' + res.stderr).toBe(0);
        const report = JSON.parse(res.stdout) as { total: number; passed: number; failed: number; status: string };
        expect(report.total).toBeGreaterThanOrEqual(10);
        expect(report.failed).toBe(0);
        expect(report.status).toBe('PASS');
    });

    test('[API-INFRA-013] Python orchestrator_core checkpoint, resume guards, OTel trace, and signed evidence bundle round-trip cleanly', () => {
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'appds-py-core-'));
        try {
            const pyCheck = `
import importlib.util, json, sys
from pathlib import Path

spec = importlib.util.spec_from_file_location("orchestrator_core", Path("scripts/orchestrator_core.py"))
core = importlib.util.module_from_spec(spec)
spec.loader.exec_module(core)

run_dir = Path(sys.argv[1])
state = {
    "run_id": "test-run",
    "status": "FAILED",
    "base_head": "abc123",
    "task_hash": "deadbeef",
    "last_completed_round": 1,
    "last_feedback": "Fix blocker X",
}
core.save_checkpoint(run_dir, state)
loaded = core.load_checkpoint(run_dir, "abc123", "deadbeef", max_rounds=3)
assert loaded["last_completed_round"] == 1
assert loaded["last_feedback"] == "Fix blocker X"

# Exhausted max_rounds must be rejected
try:
    core.load_checkpoint(run_dir, "abc123", "deadbeef", max_rounds=1)
    raise AssertionError("Expected exhausted max_rounds error")
except RuntimeError:
    pass

# PASSED checkpoint must be rejected
state["status"] = "PASSED"
core.save_checkpoint(run_dir, state)
try:
    core.load_checkpoint(run_dir, "abc123", "deadbeef", max_rounds=3)
    raise AssertionError("Expected PASSED checkpoint resume error")
except RuntimeError:
    pass

tracer = core.TraceRecorder("test-run")
sp = tracer.start_span("Phase 0")
tracer.end_span(sp, "OK")
trace_path = tracer.write(run_dir)
assert trace_path.exists()

ev_json, ev_md = core.write_evidence_bundle(run_dir, {
    "run_id": "test-run",
    "status": "PASSED",
    "mode": "full",
    "rounds_used": 1,
    "total_duration_ms": 123,
    "base_head": "abc123",
    "diff_sha256": "0000",
    "changed_files": ["scripts/qa-orchestrator.py"],
})
assert ev_json.exists() and ev_md.exists()
signed = json.loads(ev_json.read_text(encoding="utf-8"))
assert len(signed["bundle_sha256"]) == 64
print("OK")
`;
            const res = spawnSync('python3', ['-c', pyCheck, tmpDir], {
                cwd: REPO_ROOT,
                encoding: 'utf8',
                timeout: 15_000,
            });
            expect(res.status, res.stderr).toBe(0);
            expect(res.stdout.trim()).toBe('OK');
        } finally {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        }
    });

    test('[API-INFRA-016] verify-plan, verify-plan-closure, and detect_active_plan enforce task-folder plans, vague-oracle ban, traceability, blockers, and LITE cap', () => {
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'appds-plan-folder-'));
        try {
            // 1. Valid task-folder LITE plan passes when invoked with directory path
            const passDir = path.join(tmpDir, 'task-99901');
            fs.mkdirSync(passDir, { recursive: true });
            fs.writeFileSync(
                path.join(passDir, 'plan.md'),
                [
                    '# #99901 — Sample LITE plan',
                    '> **Source of Truth:** Redmine [#99901](https://redmine.eco-n-tech.co.uk/issues/99901)',
                    '> **Plan Mode:** `LITE` | **Plan Status:** `READY`',
                    '## 1. Requirements Checklist',
                    '| Status | Requirement | Dataset | Test IDs |',
                    '| :--- | :--- | :--- | :--- |',
                    '| - [ ] | **R1 — Check rate:** returns 200 and rate=120 | `D1` | `API-DEMO-901` |',
                    '## 2. Dataset & Setup Architecture',
                    '- `D1`: seeded order via `OrdersApi`, cleaned via `CleanupRegistry`.',
                    '## 3. Implementation Plan',
                    '### Goals',
                    '- Verify rate endpoint.',
                    '### Non-Goals',
                    '- No UI changes.',
                    '### Verified Facts (Evidence Ledger)',
                    '| Fact | Source | Status |',
                    '| :--- | :--- | :--- |',
                    '| `package.json` exists | `read_file` | `VERIFIED` |',
                    '### Open Questions & Blockers',
                    '| Q-ID | Unknown | Impacts | Where | Blocker |',
                    '| :--- | :--- | :--- | :--- | :--- |',
                    '| Q-1 | None | - | - | no |',
                    '### Implementation Tasks',
                    '- [ ] Step 1: Run `npm run typecheck`',
                    '### Review Focus',
                    '1. Rate persistence.',
                    '## 4. Test List',
                    '| ID | File | Tags | Dataset | Scenario & Assertions | Cleanup |',
                    '| :--- | :--- | :--- | :--- | :--- | :--- |',
                    '| `API-DEMO-901` | `demo.positive.api.spec.ts` | `@ds_api @smoke @prod_safe @positive` | `D1` | GET returns 200 and `rate === 120` | `CleanupRegistry` |',
                ].join('\n'),
                'utf8'
            );

            const passRes = spawnSync('node', ['.agents/skills/zero-trust-planning/scripts/verify-plan.mjs', passDir], {
                cwd: REPO_ROOT,
                encoding: 'utf8',
                timeout: 15_000,
            });
            expect(passRes.status, passRes.stdout + '\n' + passRes.stderr).toBe(0);
            expect(passRes.stdout).toContain('RESULT: PASS');

            // 2. Poisoned LITE plan catches vague oracle, unmapped R2, orphan R3 ID, active blocker, and >4 TC LITE cap
            const failDir = path.join(tmpDir, 'task-99902');
            fs.mkdirSync(failDir, { recursive: true });
            fs.writeFileSync(
                path.join(failDir, 'plan.md'),
                [
                    '# #99902 — Poisoned LITE plan',
                    '> **Source of Truth:** Redmine [#99902](https://redmine.eco-n-tech.co.uk/issues/99902)',
                    '> **Plan Mode:** `LITE` | **Plan Status:** `READY`',
                    '## 1. Requirements Checklist',
                    '- [ ] **R1:** API returns 200 (`API-DEMO-911`)',
                    '- [ ] **R2:** Unmapped requirement without test ID',
                    '- [ ] **R3:** Orphan mapping (`API-DEMO-999`)',
                    '## 2. Dataset & Setup Architecture',
                    '- `D1`: single order.',
                    '## 3. Implementation Plan',
                    '### Goals',
                    '- Test.',
                    '### Non-Goals',
                    '- None outside scope.',
                    '### Verified Facts (Evidence Ledger)',
                    '| Fact | Source | Status |',
                    '| :--- | :--- | :--- |',
                    '| `package.json` exists | `read_file` | `VERIFIED` |',
                    '### Open Questions & Blockers',
                    '| Q-ID | Unknown | Impacts | Where | Blocker |',
                    '| :--- | :--- | :--- | :--- | :--- |',
                    '| Q-1 | Unknown status code | R1 | dev probe | yes |',
                    '### Implementation Tasks',
                    '- [ ] Step 1: Run `npm run verify`',
                    '### Review Focus',
                    '1. Status codes.',
                    '## 4. Test List',
                    '| ID | Scenario |',
                    '| :--- | :--- |',
                    '| `API-DEMO-911` | Endpoint works correctly |',
                    '| `API-DEMO-912` | Returns 400 |',
                    '| `API-DEMO-913` | Returns 401 |',
                    '| `API-DEMO-914` | Returns 403 |',
                    '| `API-DEMO-915` | Returns 404 |',
                ].join('\n'),
                'utf8'
            );

            const failRes = spawnSync('node', ['.agents/skills/zero-trust-planning/scripts/verify-plan.mjs', failDir], {
                cwd: REPO_ROOT,
                encoding: 'utf8',
                timeout: 15_000,
            });
            expect(failRes.status).toBe(1);
            expect(failRes.stdout).toContain('[VAGUE_EXPECTED_RESULT]');
            expect(failRes.stdout).toContain('[UNMAPPED_REQUIREMENT]');
            expect(failRes.stdout).toContain('[ORPHAN_REQUIREMENT_TEST_ID]');
            expect(failRes.stdout).toContain('[UNRESOLVED_OPEN_BLOCKER]');
            expect(failRes.stdout).toContain('[LITE_SCOPE_EXCEEDED]');

            // 3. orchestrator_core.detect_active_plan resolves task-folder plans from dir and file references
            const pyCheck = `
import importlib.util, sys
from pathlib import Path

spec = importlib.util.spec_from_file_location("orchestrator_core", Path("scripts/orchestrator_core.py"))
core = importlib.util.module_from_spec(spec)
spec.loader.exec_module(core)

tmp_root = Path(sys.argv[1])
folder = tmp_root / "plans" / "active" / "task-77777"
folder.mkdir(parents=True, exist_ok=True)
(folder / "plan.md").write_text("# #77777", encoding="utf-8")

assert core.detect_active_plan("Implement plans/active/task-77777/plan.md", repo_root=tmp_root) == "plans/active/task-77777/plan.md"
assert core.detect_active_plan("Implement plans/active/task-77777/", repo_root=tmp_root) == "plans/active/task-77777/plan.md"
assert core.detect_active_plan("", explicit_plan="plans/active/task-77777", repo_root=tmp_root) == "plans/active/task-77777/plan.md"
print("OK")
`;
            const pyRes = spawnSync('python3', ['-c', pyCheck, tmpDir], {
                cwd: REPO_ROOT,
                encoding: 'utf8',
                timeout: 15_000,
            });
            expect(pyRes.status, pyRes.stderr).toBe(0);
            expect(pyRes.stdout.trim()).toBe('OK');

            // 4. verify-plan-closure rejects evidence.json from a different task folder despite identical plan.md basename
            const evDir = path.join(tmpDir, 'logs', 'orchestrator', 'run-1');
            fs.mkdirSync(evDir, { recursive: true });
            fs.writeFileSync(
                path.join(evDir, 'evidence.json'),
                JSON.stringify({
                    status: 'PASSED',
                    gates: 'PASS',
                    review: 'SKIPPED',
                    plan_path: 'plans/active/task-88888/plan.md',
                }),
                'utf8'
            );
            const closedDir = path.join(tmpDir, 'plans', 'active', 'task-77777');
            fs.mkdirSync(closedDir, { recursive: true });
            fs.writeFileSync(
                path.join(closedDir, 'plan.md'),
                '# #77777\n- [x] Done\nEvidence: logs/orchestrator/run-1/evidence.json\n',
                'utf8'
            );
            const closureCheck = spawnSync(
                'node',
                [
                    '-e',
                    `import { validateSinglePlanClosure } from './scripts/verify-plan-closure.mjs'; const r = validateSinglePlanClosure('plans/active/task-77777/plan.md', ${JSON.stringify(tmpDir)}); if (r.ok) process.exit(1); console.log(r.error);`,
                ],
                { cwd: REPO_ROOT, encoding: 'utf8', timeout: 15_000 }
            );
            expect(closureCheck.status, closureCheck.stderr).toBe(0);
            expect(closureCheck.stdout).toContain('belongs to a different plan');
        } finally {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        }
    });

    test('[API-INFRA-017] Reverse-import affected selector and v3 metrics failure breakdown work deterministically', () => {
        const depRes = spawnSync(
            'node',
            [
                'scripts/select-affected-tests.mjs',
                '--env=dev',
                '--files=tests/api/infra/support/orchestrator-v2.positive.api.support.ts',
                '--max-dependent=5',
                '--json',
            ],
            { cwd: REPO_ROOT, encoding: 'utf8', timeout: 15_000 }
        );
        expect(depRes.status, depRes.stderr).toBe(0);
        const depParsed = JSON.parse(depRes.stdout) as AffectedSelectionJson;
        expect(depParsed.dependentSpecs).toContain('tests/api/infra/orchestrator-v2.positive.api.spec.ts');

        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'appds-orch-v3-metrics-'));
        try {
            const ledgerFile = path.join(tmpDir, 'runs.jsonl');
            const runs = [
                {
                    run_id: 'm1',
                    status: 'PASSED',
                    rounds_used: 1,
                    total_duration_ms: 10000,
                    token_usage: {
                        total_tokens: 5000,
                        cache_read_tokens: 2000,
                        estimated_cost_usd: 0.01,
                        source: 'exact',
                    },
                },
                { run_id: 'm2', status: 'AUTHOR_BLOCKED', rounds_used: 1, total_duration_ms: 3000 },
                { run_id: 'm3', status: 'CONFIG_INPUT_ERROR', rounds_used: 0, total_duration_ms: 100 },
                { run_id: 'm4', status: 'PRODUCT_BUG_SUSPECTED', rounds_used: 1, total_duration_ms: 8000 },
                { run_id: 'm5', status: 'TIMEOUT', rounds_used: 1, total_duration_ms: 180000 },
            ];
            fs.writeFileSync(ledgerFile, runs.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');

            const metRes = spawnSync('node', ['scripts/orchestrator-metrics.mjs', `--ledger=${ledgerFile}`, '--json'], {
                cwd: REPO_ROOT,
                encoding: 'utf8',
                timeout: 15_000,
            });
            expect(metRes.status, metRes.stderr).toBe(0);
            const metrics = JSON.parse(metRes.stdout) as OrchestratorMetricsJson;
            expect(metrics.failureBreakdown?.harnessSetupErrors).toBe(2);
            expect(metrics.failureBreakdown?.productBugs).toBe(1);
            expect(metrics.failureBreakdown?.agentQualityFailures).toBe(1);
            expect(metrics.effectiveTotalRuns).toBe(2);
            expect(metrics.effectivePassRatePct).toBe(50);
            expect(metrics.tokenUsage?.exactUsageRuns).toBe(1);
            expect(metrics.tokenUsage?.totalCacheReadTokens).toBe(2000);
        } finally {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        }
    });
});
