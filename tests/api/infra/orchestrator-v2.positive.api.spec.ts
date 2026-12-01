import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const REPO_ROOT = process.cwd();

interface AffectedSelectionJson {
    env: string;
    repeatEach: number;
    commands: Array<{ group: string; specs: string[]; cmd: string }>;
    skipped: Array<{ group: string; specs: string[]; reason: string }>;
}

interface OrchestratorMetricsJson {
    totalRuns: number;
    passedCount: number;
    passRatePct: number;
    passAt1Count: number;
    passAt1RatePct: number;
    circuitBreakerCount: number;
    topBlockers: Array<{ reason: string; count: number }>;
}

interface GcHygieneJson {
    errorCount: number;
    warnCount: number;
    status: string;
    findings: Array<{ severity: string; category: string; target: string }>;
}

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
});
