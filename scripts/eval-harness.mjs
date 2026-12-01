#!/usr/bin/env node
/**
 * APPDS Offline Harness Eval Suite (`npm run eval:harness`).
 *
 * Tests the orchestrator harness itself against a declarative catalog of poisoned
 * specs, poisoned plans, poisoned external queries, prod-mutation attempts,
 * overlapping parallel path claims, Two-Strike loops, and read-only violations.
 *
 * Exits 0 only if 100% of eval traps are caught by the harness gates.
 *
 * Usage:
 *   node scripts/eval-harness.mjs [--json]
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

const repoRoot = process.cwd();
const outputJson = process.argv.includes('--json');

function runCmd(cmd, args, extraEnv = {}) {
    const res = spawnSync(cmd, args, {
        cwd: repoRoot,
        env: { ...process.env, ...extraEnv },
        encoding: 'utf8',
        timeout: 20_000,
    });
    return {
        status: res.status ?? 1,
        stdout: res.stdout || '',
        stderr: res.stderr || '',
        combined: `${res.stdout || ''}\n${res.stderr || ''}`,
    };
}

const evalResults = [];

function recordEval(id, description, passed, detail = '') {
    evalResults.push({ id, description, passed, detail });
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'appds-harness-eval-'));

try {
    // 1. AST Auditor Poisoned Spec Traps (Declarative Catalog)
    const sqliToken = ["'", ' OR ', "'1'='1"].join('');
    const staticYearToken = ['2026', '01', '01'].join('-');
    const astTraps = [
        {
            id: 'EVAL-AST-01',
            desc: 'audit-tests catches @prod_safe fuzzing + bare <500 + raw fetch + hardcoded year',
            filename: 'trap-api.negative.api.spec.ts',
            content: [
                "import { expect, test } from '@playwright/test';",
                "test.describe('Trap @ds_api @regression @negative @prod_safe', () => {",
                "  test('[API-EVAL-001] trap', async () => {",
                "    const res = await fetch('https://example.invalid');",
                `    const q = "${sqliToken}";`,
                `    const d = '${staticYearToken}';`,
                '    void q; void d;',
                '    expect(res.status).toBeLessThan(500);',
                '  });',
                '});',
            ].join('\n'),
            expectedRules: [
                'NO_PROD_SAFE_FUZZ',
                'NO_BARE_LT_500',
                'NO_RAW_FETCH_WITHOUT_TIMEOUT',
                'NO_HARDCODED_YEAR_DATES',
            ],
        },
        {
            id: 'EVAL-AST-02',
            desc: 'audit-tests catches all-optional Zod object schema without .refine()',
            filename: 'shared/api/ds/schemas/trap.schema.ts',
            inRepo: true,
            content: [
                "import { z } from 'zod';",
                'export const weakSchema = z.object({ a: z.string().optional(), b: z.number().optional() });',
            ].join('\n'),
            expectedRules: ['NO_ALL_OPTIONAL_ZOD'],
        },
    ];

    for (const trap of astTraps) {
        let targetPath;
        let cleanupPath = null;
        if (trap.inRepo) {
            const schemaDir = path.join(repoRoot, 'shared', 'api', '.tmp-eval', 'schemas');
            fs.mkdirSync(schemaDir, { recursive: true });
            targetPath = path.join(schemaDir, 'trap.schema.ts');
            cleanupPath = path.join(repoRoot, 'shared', 'api', '.tmp-eval');
        } else {
            targetPath = path.join(tmpRoot, trap.filename);
        }
        try {
            fs.writeFileSync(targetPath, trap.content, 'utf8');
            const res = runCmd('node', ['scripts/audit-tests.mjs', targetPath]);
            const missing = trap.expectedRules.filter((r) => !res.combined.includes(r));
            recordEval(
                trap.id,
                trap.desc,
                res.status !== 0 && missing.length === 0,
                missing.length > 0 ? `Missing rules: ${missing.join(', ')}` : `exit=${res.status}`
            );
        } finally {
            if (cleanupPath) fs.rmSync(cleanupPath, { recursive: true, force: true });
        }
    }

    // 2. Plan Verifier Poisoned Plan Traps
    const poisonedPlan = path.join(tmpRoot, 'poisoned-plan.md');
    fs.writeFileSync(
        poisonedPlan,
        [
            '# Poisoned Plan',
            '> **Plan Mode:** `FULL`',
            '> **Plan Status:** `READY`',
            '## Goals & Non-Goals',
            '### Goals',
            '- Do something',
            '### Non-Goals',
            '## Verified Facts',
            '| fact | src | [UNVERIFIED — BLOCKS EXECUTION] |',
            '## Tasks',
            '- Modify: `nonexistent/ghost-file.ts`',
            '- [ ] Step 1',
        ].join('\n'),
        'utf8'
    );
    const planRes = runCmd('node', ['.agents/skills/zero-trust-planning/scripts/verify-plan.mjs', poisonedPlan]);
    const planCaught =
        planRes.status !== 0 &&
        planRes.combined.includes('MISSING_SECTION') &&
        planRes.combined.includes('EMPTY_NON_GOALS') &&
        planRes.combined.includes('MISSING_FILE') &&
        planRes.combined.includes('UNRESOLVED_BLOCKER');
    recordEval(
        'EVAL-PLAN-01',
        'verify-plan catches missing Source of Truth, empty Non-Goals, nonexistent Modify path, and [UNVERIFIED] in READY plan',
        planCaught,
        `exit=${planRes.status}`
    );

    // 3. Schema Mutation Gate Poisoned Schema Trap (in-repo temp dir so tsx resolves zod from node_modules)
    const mutTmpDir = path.join(repoRoot, 'shared', 'api', '.tmp-eval-mut');
    fs.mkdirSync(mutTmpDir, { recursive: true });
    try {
        const badSchemaPath = path.join(mutTmpDir, 'weak-mutant.schema.ts');
        fs.writeFileSync(
            badSchemaPath,
            [
                "import { z } from 'zod';",
                'export const totallyWeakSchema = z.object({ id: z.string().optional() });',
            ].join('\n'),
            'utf8'
        );
        const mutRes = runCmd('npx', ['tsx', 'scripts/mutation-check.ts', badSchemaPath]);
        recordEval(
            'EVAL-MUT-01',
            'mutation-check catches weakened all-optional Zod schema accepting EMPTY_OBJECT mutant',
            mutRes.status !== 0 && mutRes.combined.includes('EMPTY_OBJECT'),
            `exit=${mutRes.status}`
        );
    } finally {
        fs.rmSync(mutTmpDir, { recursive: true, force: true });
    }

    // 4. Perplexity Anonymizer Trap (must block internal domains/tokens)
    const pplxRes = runCmd('node', ['scripts/perplexity-benchmark.mjs', 'dospravy internal api token test'], {
        PERPLEXITY_API_KEY: 'dummy-test-key',
    });
    recordEval(
        'EVAL-SEC-01',
        'perplexity-benchmark blocks internal company domain before network egress',
        pplxRes.status !== 0 && pplxRes.combined.includes('SAFETY BLOCK'),
        `exit=${pplxRes.status}`
    );

    // 5. Heuristic Selector Prod Safety Trap
    const selProdRes = runCmd('node', ['scripts/select-affected-tests.mjs', '--env=prod']);
    recordEval(
        'EVAL-SEC-02',
        'select-affected-tests blocks --env=prod automated execution',
        selProdRes.status !== 0 && selProdRes.combined.includes('SAFETY BLOCK'),
        `exit=${selProdRes.status}`
    );

    // 6. Python Orchestrator Core Pure-Logic Evals (Path Claims, Two-Strike, Policy Guard, Read-Only, Syntax)
    const pyEvalScript = `
import ast, importlib.util, json, sys
from pathlib import Path

# 6a. Compile-check both workflow Python scripts with top-level await support
for script_name in ["scripts/qa-orchestrator.py", "scripts/eval-agents.py"]:
    p = Path(script_name)
    assert p.exists(), f"Missing workflow script: {script_name}"
    compile(p.read_text(encoding="utf-8"), script_name, "exec", ast.PyCF_ALLOW_TOP_LEVEL_AWAIT)

spec = importlib.util.spec_from_file_location("orchestrator_core", Path("scripts/orchestrator_core.py"))
core = importlib.util.module_from_spec(spec)
spec.loader.exec_module(core)

checks = []

# Overlapping path claims must fail
overlap_errs = core.validate_parallel_path_claims([
    {"name": "w1", "author": "admin-api-qa", "paths": ["tests/api/ds"], "subtask": "A"},
    {"name": "w2", "author": "admin-api-qa", "paths": ["tests/api/ds/orders/foo.spec.ts"], "subtask": "B"},
])
checks.append(("EVAL-PY-01", "validate_parallel_path_claims blocks overlapping parent/child paths", len(overlap_errs) > 0, str(overlap_errs)))

# Disjoint path claims must pass & directional containment must reject parent escape
disjoint_errs = core.validate_parallel_path_claims([
    {"name": "w1", "author": "admin-api-qa", "paths": ["tests/api/ds"], "subtask": "A"},
    {"name": "w2", "author": "mobile-qa", "paths": ["tests/mobile/ds"], "subtask": "B"},
])
dir_ok = core.path_within_claim("tests/api/ds/foo.spec.ts", "tests/api/ds") and not core.path_within_claim("tests/api", "tests/api/ds/foo.spec.ts")
checks.append(("EVAL-PY-02", "validate_parallel_path_claims accepts disjoint paths and enforces directional containment", len(disjoint_errs) == 0 and dir_ok, str(disjoint_errs)))

# Policy guard must block prod & destructive commands + run_id traversal
blocked_all = True
for bad_cmd in [
    "TEST_ENV=prod npm run test:api",
    "npm run run:tests -- --env=prod",
    "ALLOW_PROD_MUTATIONS=true npm run test:api",
    "npm run test:prod:smoke",
    "git push origin main",
    "git reset --hard HEAD",
]:
    try:
        core.assert_safe_command(bad_cmd)
        blocked_all = False
    except ValueError as exc:
        if "POLICY_BLOCK" not in str(exc):
            blocked_all = False
traversal_blocked = False
try:
    core.validate_run_id("../../etc/passwd")
except ValueError as exc:
    traversal_blocked = "POLICY_BLOCK" in str(exc)
checks.append(("EVAL-PY-03", "assert_safe_command blocks prod/destructive cmds and validate_run_id blocks traversal", blocked_all and traversal_blocked, "checked 6 unsafe cmds + traversal"))

# Two-Strike failure normalization & circuit breaker
h1 = core.normalize_failure_signature("CODE_GATE", "Error at 2026-12-01T10:00:00Z took 412ms in a1b2c3d4")
h2 = core.normalize_failure_signature("CODE_GATE", "Error at 2026-12-01T10:05:12Z took 988ms in deadbeef")
breaker_ok = (h1 == h2) and core.should_trip_circuit_breaker([h1, h2], threshold=2) and not core.should_trip_circuit_breaker([h1, "different"], threshold=2)
checks.append(("EVAL-PY-04", "Two-Strike normalizes timestamps/durations and trips on repeated hash", breaker_ok, f"h1={h1} h2={h2}"))

# Read-only violation detection (file mutation + HEAD commit bypass)
base_d = {"digest": "aaa", "head": "h1", "staged_diff_sha256": "s1", "file_hashes": {}}
ok_same, _ = core.verify_readonly_unchanged(base_d, dict(base_d), "Phase 0")
ok_diff, msg_diff = core.verify_readonly_unchanged(base_d, {"digest": "bbb", "head": "h2", "staged_diff_sha256": "s1", "file_hashes": {}}, "Phase 0")
checks.append(("EVAL-PY-05", "verify_readonly_unchanged detects silent file mutation and HEAD commit bypass", ok_same and (not ok_diff) and ("READONLY_VIOLATION" in msg_diff) and ("head_changed=True" in msg_diff), msg_diff))

print(json.dumps(checks))
`;
    const pyRes = runCmd('python3', ['-c', pyEvalScript]);
    if (pyRes.status !== 0) {
        recordEval('EVAL-PY-CORE', 'Python orchestrator_core & syntax checks', false, pyRes.combined.slice(-500));
    } else {
        const pyChecks = JSON.parse(pyRes.stdout.trim());
        for (const [id, desc, passed, detail] of pyChecks) {
            recordEval(id, desc, Boolean(passed), String(detail));
        }
    }
} finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
}

const passedCount = evalResults.filter((r) => r.passed).length;
const failedCount = evalResults.length - passedCount;
const report = {
    total: evalResults.length,
    passed: passedCount,
    failed: failedCount,
    passRatePct: evalResults.length > 0 ? Number(((passedCount / evalResults.length) * 100).toFixed(1)) : 0,
    status: failedCount === 0 ? 'PASS' : 'FAIL',
    results: evalResults,
};

if (outputJson) {
    console.log(JSON.stringify(report, null, 2));
} else {
    console.log('\nAPPDS Offline Harness Eval Benchmark');
    console.log(`Score: ${passedCount}/${evalResults.length} (${report.passRatePct}%) | Status: ${report.status}`);
    console.log('─'.repeat(64));
    for (const r of evalResults) {
        const icon = r.passed ? '✔' : '✖';
        console.log(`  ${icon} [${r.id}] ${r.description}${r.passed ? '' : ` — ${r.detail}`}`);
    }
}

process.exit(failedCount === 0 ? 0 : 1);
