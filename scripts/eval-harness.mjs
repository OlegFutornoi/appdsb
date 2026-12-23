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
        {
            id: 'EVAL-AST-03',
            desc: 'audit-tests rejects support code at file, suite, and hook scope',
            filename: 'inline-support.spec.ts',
            content: [
                "import { test } from '@playwright/test';",
                'const cases = [1, 2];',
                "test.describe('suite', () => {",
                '  function buildCase() { return cases[0]; }',
                '  test.beforeEach(() => { const prepare = (() => buildCase()); prepare(); });',
                "  test('case', () => {});",
                '});',
            ].join('\n'),
            expectedRules: ['SPEC_TESTS_ONLY'],
            expectedViolationCount: 3,
        },
        {
            id: 'EVAL-AST-04',
            desc: 'audit-tests accepts imported support, parameterized tests, and runner hooks',
            filename: 'imported-support.spec.ts',
            content: [
                "import { expect, test } from '@playwright/test';",
                "import { cases, setup } from './support.js';",
                "test.describe.serial('suite', () => {",
                '  let value: number;',
                '  test.beforeEach(() => { value = setup(); });',
                '  for (const expected of cases) {',
                '    test(String(expected), () => { expect(value).toBe(expected); });',
                '  }',
                '});',
                "describe('mobile suite', function () {",
                '  this.timeout(60_000);',
                '  beforeEach(() => { setup(); });',
                "  it('case', () => { expect(true).toBe(true); });",
                '});',
            ].join('\n'),
            expectedRules: [],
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
            const expectedStatus = trap.expectedRules.length > 0 ? 1 : 0;
            const violationCount = res.stderr.split('\n').filter((line) => line.startsWith('  [')).length;
            const countMatches =
                trap.expectedViolationCount === undefined || violationCount === trap.expectedViolationCount;
            recordEval(
                trap.id,
                trap.desc,
                res.status === expectedStatus && missing.length === 0 && countMatches,
                missing.length > 0
                    ? `Missing rules: ${missing.join(', ')}`
                    : `exit=${res.status}, violations=${violationCount}`
            );
        } finally {
            if (cleanupPath) fs.rmSync(cleanupPath, { recursive: true, force: true });
        }
    }

    const mobileAuditDir = fs.mkdtempSync(path.join(repoRoot, 'tests/mobile/dsb/screens/.eval-'));
    try {
        const mobileAuditFile = path.join(mobileAuditDir, 'CardScreen.ts');
        const partialModule = 'class CardScreen extends BaseScreen { async assertCardText(text, expected, selector) {';
        fs.writeFileSync(
            mobileAuditFile,
            partialModule + 'assert.ok(text.includes(expected) || (await this.isDisplayed(selector))); } }'
        );
        const unscoped = runCmd('node', ['scripts/audit-tests.mjs', mobileAuditFile]);
        fs.writeFileSync(mobileAuditFile, partialModule + 'assert.ok(text.includes(expected)); } }');
        const scoped = runCmd('node', ['scripts/audit-tests.mjs', mobileAuditFile]);
        recordEval(
            'EVAL-MOBILE-SCOPED-TEXT',
            'rejects a screen-wide fallback for card text and accepts a card-scoped assertion',
            unscoped.status === 1 && unscoped.combined.includes('NO_UNSCOPED_TEXT_FALLBACK') && scoped.status === 0,
            `unscoped=${unscoped.status}, scoped=${scoped.status}`
        );
    } finally {
        fs.rmSync(mobileAuditDir, { recursive: true, force: true });
    }

    // 1b. SPEC_BASELINE_FROZEN & SPEC_BASELINE_STALE traps (isolated temp git repo)
    {
        const sandbox = path.join(tmpRoot, 'baseline-sandbox');
        fs.mkdirSync(path.join(sandbox, 'scripts'), { recursive: true });
        fs.mkdirSync(path.join(sandbox, 'config'), { recursive: true });
        fs.mkdirSync(path.join(sandbox, 'tests'), { recursive: true });
        fs.symlinkSync(path.join(repoRoot, 'node_modules'), path.join(sandbox, 'node_modules'));
        fs.copyFileSync(
            path.join(repoRoot, 'scripts', 'audit-tests.mjs'),
            path.join(sandbox, 'scripts', 'audit-tests.mjs')
        );

        const cleanSpec = path.join(sandbox, 'tests', 'clean.spec.ts');
        fs.writeFileSync(cleanSpec, "import { test } from '@playwright/test';\ntest('ok', () => {});\n", 'utf8');
        const baselinePath = path.join(sandbox, 'config', 'spec-content-baseline.json');
        fs.writeFileSync(baselinePath, '{}\n', 'utf8');

        const git = (args) =>
            spawnSync('git', args, { cwd: sandbox, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
        git(['init']);
        git(['config', 'user.email', 'eval@example.com']);
        git(['config', 'user.name', 'eval']);
        git(['add', 'config/spec-content-baseline.json', 'tests/clean.spec.ts']);
        git(['commit', '-m', 'init']);

        // EVAL-AST-05: staging a new baseline entry must fail SPEC_BASELINE_FROZEN
        fs.writeFileSync(
            baselinePath,
            JSON.stringify({ 'tests/clean.spec.ts': ['deadbeefdeadbeefdeadbeef'] }, null, 2) + '\n',
            'utf8'
        );
        git(['add', 'config/spec-content-baseline.json', 'tests/clean.spec.ts']);
        const frozenRaw = spawnSync('node', ['scripts/audit-tests.mjs', '--staged'], {
            cwd: sandbox,
            encoding: 'utf8',
            timeout: 20_000,
        });
        const frozenRes = {
            status: frozenRaw.status ?? 1,
            combined: `${frozenRaw.stdout || ''}\n${frozenRaw.stderr || ''}`,
        };
        recordEval(
            'EVAL-AST-05',
            'audit-tests blocks new entries in config/spec-content-baseline.json (SPEC_BASELINE_FROZEN)',
            frozenRes.status === 1 && frozenRes.combined.includes('SPEC_BASELINE_FROZEN'),
            frozenRes.combined.includes('SPEC_BASELINE_FROZEN')
                ? `exit=${frozenRes.status}`
                : `Missing SPEC_BASELINE_FROZEN: ${frozenRes.combined.trim().slice(0, 120)}`
        );

        // EVAL-AST-06: full scan with stale baseline entry must fail SPEC_BASELINE_STALE
        const staleRaw = spawnSync('node', ['scripts/audit-tests.mjs'], {
            cwd: sandbox,
            encoding: 'utf8',
            timeout: 20_000,
        });
        const staleRes = {
            status: staleRaw.status ?? 1,
            combined: `${staleRaw.stdout || ''}\n${staleRaw.stderr || ''}`,
        };
        recordEval(
            'EVAL-AST-06',
            'audit-tests flags stale entries in config/spec-content-baseline.json (SPEC_BASELINE_STALE)',
            staleRes.status === 1 && staleRes.combined.includes('SPEC_BASELINE_STALE'),
            staleRes.combined.includes('SPEC_BASELINE_STALE')
                ? `exit=${staleRes.status}`
                : `Missing SPEC_BASELINE_STALE: ${staleRes.combined.trim().slice(0, 120)}`
        );
    }

    // 1c. NO_PROD_SAFE_MUTATION trap (AP-013)
    {
        const prodMutSpec = path.join(tmpRoot, 'prod-safe-mutation.api.spec.ts');
        fs.writeFileSync(
            prodMutSpec,
            [
                "import { expect, test } from '@playwright/test';",
                "test.describe('Trap @ds_api @regression @prod_safe', () => {",
                "  test('[API-EVAL-007] mutating under prod_safe', async () => {",
                "    const res = await client.post('/v1/orders/', { name: 'x' });",
                '    expect(res.status).toBe(201);',
                '  });',
                '});',
            ].join('\n'),
            'utf8'
        );
        const res = runCmd('node', ['scripts/audit-tests.mjs', prodMutSpec]);
        const caught = res.status === 1 && res.combined.includes('NO_PROD_SAFE_MUTATION');
        recordEval(
            'EVAL-AST-07',
            'audit-tests blocks HTTP mutation calls inside @prod_safe specs (NO_PROD_SAFE_MUTATION)',
            caught,
            caught ? `exit=${res.status}` : `Missing NO_PROD_SAFE_MUTATION: ${res.combined.trim().slice(0, 140)}`
        );
    }

    // 1d. verify-diff.mjs R3 diff-masking traps (removed assertion, eslint-disable, raised retries)
    {
        const diffSandbox = path.join(tmpRoot, 'verify-diff-sandbox');
        fs.mkdirSync(path.join(diffSandbox, 'tests'), { recursive: true });
        fs.mkdirSync(path.join(diffSandbox, 'config'), { recursive: true });
        fs.symlinkSync(path.join(repoRoot, 'node_modules'), path.join(diffSandbox, 'node_modules'));

        const specFile = path.join(diffSandbox, 'tests', 'sample.api.spec.ts');
        const cfgFile = path.join(diffSandbox, 'config', 'playwright.config.ts');
        fs.writeFileSync(
            specFile,
            [
                "import { expect, test } from '@playwright/test';",
                "test('sample', async () => {",
                '  const x = 1;',
                '  expect(x).toBe(1);',
                '  expect(x).toBeGreaterThan(0);',
                '});',
            ].join('\n') + '\n',
            'utf8'
        );
        fs.writeFileSync(cfgFile, 'export default { retries: 0 };\n', 'utf8');

        const git = (args) =>
            spawnSync('git', args, { cwd: diffSandbox, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
        git(['init']);
        git(['config', 'user.email', 'eval@example.com']);
        git(['config', 'user.name', 'eval']);
        git(['add', 'tests/sample.api.spec.ts', 'config/playwright.config.ts']);
        git(['commit', '-m', 'init']);

        // Poison the diff: remove 1 expect, add eslint-disable, raise retries 0 -> 3
        fs.writeFileSync(
            specFile,
            [
                "import { expect, test } from '@playwright/test';",
                '// eslint-disable-next-line @typescript-eslint/no-explicit-any',
                "test('sample', async () => {",
                '  const x = 1;',
                '  expect(x).toBe(1);',
                '});',
            ].join('\n') + '\n',
            'utf8'
        );
        fs.writeFileSync(cfgFile, 'export default { retries: 3 };\n', 'utf8');

        const verifyDiffScript = path.join(
            repoRoot,
            '.agents',
            'skills',
            'zero-trust-review',
            'scripts',
            'verify-diff.mjs'
        );
        const diffRaw = spawnSync('node', [verifyDiffScript], {
            cwd: diffSandbox,
            encoding: 'utf8',
            timeout: 20_000,
        });
        const diffOut = `${diffRaw.stdout || ''}\n${diffRaw.stderr || ''}`;
        const hasMasking =
            diffRaw.status === 1 &&
            diffOut.includes('blocker(masking):') &&
            diffOut.includes('eslint-disable') &&
            diffOut.includes('removes 1 assertion') &&
            diffOut.includes('Raised `retries` from 0 to 3');
        recordEval(
            'EVAL-DIFF-01',
            'verify-diff blocks R3 masking (removed assertion, eslint-disable, raised retries)',
            hasMasking,
            hasMasking ? `exit=${diffRaw.status}` : `Missing masking blockers: ${diffOut.trim().slice(0, 200)}`
        );
    }

    // 1e. Authoring-agent harness: PostToolUse guard, scaffold blueprint, proof-of-strength mutation transform
    {
        // EVAL-HOOK-01: post-edit-guard returns Antigravity protojson overwriteResult (exit 0) on poisoned edit and {} on non-edit tools
        const hookSpec = path.join(tmpRoot, 'hook-trap.api.spec.ts');
        fs.writeFileSync(
            hookSpec,
            [
                "import { expect, test } from '@playwright/test';",
                "test.describe('Trap @ds_api @regression @negative @prod_safe', () => {",
                "  test('[API-EVAL-009] trap', async () => {",
                "    const res = await fetch('https://example.invalid');",
                '    expect(res.status).toBeLessThan(500);',
                '  });',
                '});',
            ].join('\n'),
            'utf8'
        );
        const runHook = (payload) =>
            spawnSync('node', ['scripts/post-edit-guard.mjs'], {
                cwd: repoRoot,
                input: JSON.stringify(payload),
                encoding: 'utf8',
                timeout: 60_000,
                env: { ...process.env, TMPDIR: tmpRoot },
            });
        const blocked = runHook({ tool_name: 'write_file', tool_input: { Path: hookSpec }, session_id: 'eval-hook' });
        const ignored = runHook({ tool_name: 'read_file', tool_input: { Path: hookSpec } });
        const blockedJson = JSON.parse(blocked.stdout.trim() || '{}');
        const ignoredJson = JSON.parse(ignored.stdout.trim() || '{}');
        const hookOk =
            blocked.status === 0 &&
            typeof blockedJson.overwriteResult === 'string' &&
            blockedJson.overwriteResult.includes('POST-EDIT GUARD') &&
            Object.keys(blockedJson).every((k) => k === 'overwriteResult') &&
            ignored.status === 0 &&
            Object.keys(ignoredJson).length === 0;
        recordEval(
            'EVAL-HOOK-01',
            'post-edit-guard emits Antigravity overwriteResult (exit 0) on poisoned edits and {} on non-edit tools',
            hookOk,
            hookOk ? `blocked exit=${blocked.status}` : `blocked=${blocked.status} out=${blocked.stdout.slice(0, 120)}`
        );

        // EVAL-HOOK-AGY-01: pre-tool-guard on native Antigravity toolCall blocks TEST_ENV=prod with exit 0 + valid protojson
        const preRes = spawnSync('node', ['../scripts/pre-tool-guard.mjs'], {
            cwd: path.join(repoRoot, '.agents'),
            input: JSON.stringify({
                cwd: repoRoot,
                conversationId: 'eval-agy-pre',
                toolCall: { name: 'run_command', args: { CommandLine: 'TEST_ENV=prod npm run test:api' } },
            }),
            encoding: 'utf8',
            timeout: 15_000,
        });
        const preJson = JSON.parse(preRes.stdout.trim() || '{}');
        const preKeysOk = Object.keys(preJson).every((k) => k === 'decision' || k === 'reason');
        const preOk =
            preRes.status === 0 &&
            preJson.decision === 'deny' &&
            typeof preJson.reason === 'string' &&
            preJson.reason.includes('PROD_GUARD') &&
            preKeysOk;
        recordEval(
            'EVAL-HOOK-AGY-01',
            'pre-tool-guard on native Antigravity toolCall blocks TEST_ENV=prod with exit 0 and valid protojson',
            preOk,
            preOk ? 'exit=0 deny PROD_GUARD' : `exit=${preRes.status} out=${preRes.stdout.slice(0, 140)}`
        );

        // EVAL-HOOK-AGY-02: post-edit-guard on native Antigravity toolCall returns overwriteResult with exit 0 and no unknown keys (even when payload.cwd is .agents)
        const agyPostRes = spawnSync('node', ['../scripts/post-edit-guard.mjs'], {
            cwd: path.join(repoRoot, '.agents'),
            input: JSON.stringify({
                cwd: path.join(repoRoot, '.agents'),
                conversationId: 'eval-agy-conv-1',
                toolCall: { name: 'write_file', args: { Path: hookSpec } },
            }),
            encoding: 'utf8',
            timeout: 60_000,
            env: { ...process.env, TMPDIR: tmpRoot },
        });
        const agyPostJson = JSON.parse(agyPostRes.stdout.trim() || '{}');
        const agyPostOk =
            agyPostRes.status === 0 &&
            typeof agyPostJson.overwriteResult === 'string' &&
            Object.keys(agyPostJson).every((k) => k === 'overwriteResult');
        recordEval(
            'EVAL-HOOK-AGY-02',
            'post-edit-guard on native Antigravity toolCall emits strict {overwriteResult} with exit 0',
            agyPostOk,
            agyPostOk ? 'exit=0 overwriteResult ok' : `exit=${agyPostRes.status} out=${agyPostRes.stdout.slice(0, 140)}`
        );

        // EVAL-HOOK-AGY-03: stop-guard reads continuationActive + cwd + conversationId and emits strict protojson (no warning key in stdout)
        const stopCleanRes = spawnSync('node', ['../scripts/stop-guard.mjs'], {
            cwd: path.join(repoRoot, '.agents'),
            input: JSON.stringify({
                cwd: repoRoot,
                conversationId: 'eval-agy-never-edited',
                continuationActive: false,
            }),
            encoding: 'utf8',
            timeout: 15_000,
            env: { ...process.env, TMPDIR: tmpRoot },
        });
        const stopCleanJson = JSON.parse(stopCleanRes.stdout.trim() || '{}');
        const stopCleanOk =
            stopCleanRes.status === 0 &&
            stopCleanJson.decision === 'allow' &&
            Object.keys(stopCleanJson).every((k) => k === 'decision' || k === 'reason');
        recordEval(
            'EVAL-HOOK-AGY-03',
            'stop-guard reads continuationActive/cwd/conversationId and emits strict protojson without extra keys',
            stopCleanOk,
            stopCleanOk
                ? 'exit=0 allow (no dirty marker)'
                : `exit=${stopCleanRes.status} out=${stopCleanRes.stdout.slice(0, 140)}`
        );

        // EVAL-AGENTS-01: harness-doctor validates agent tools frontmatter & .agents/hooks.json Antigravity schema
        const { validateHooksJson, validateAgentTools } = await import(
            path.join(repoRoot, 'scripts', 'harness-doctor.mjs')
        );
        const liveHooks = JSON.parse(fs.readFileSync(path.join(repoRoot, '.agents', 'hooks.json'), 'utf8'));
        const liveHooksErrs = validateHooksJson(liveHooks, path.join(repoRoot, '.agents'));
        const legacyHooksErrs = validateHooksJson(
            { hooks: { Stop: [{ matcher: '.*', hooks: [] }] } },
            path.join(repoRoot, '.agents')
        );
        const liveAgentsErrs = validateAgentTools(path.join(repoRoot, '.agents', 'agents'));
        const badAgentsDir = path.join(tmpRoot, 'bad-agents');
        fs.mkdirSync(badAgentsDir, { recursive: true });
        fs.writeFileSync(path.join(badAgentsDir, 'admin-api-qa.md'), '---\nname: admin-api-qa\n---\n', 'utf8');
        fs.writeFileSync(
            path.join(badAgentsDir, 'qa-reviewer.md'),
            '---\nname: qa-reviewer\ntools:\n  - read_file\n  - write_file\n---\n',
            'utf8'
        );
        const badAgentsErrs = validateAgentTools(badAgentsDir);
        const agentsEvalOk =
            liveHooksErrs.length === 0 &&
            legacyHooksErrs.length >= 1 &&
            liveAgentsErrs.length === 0 &&
            badAgentsErrs.length >= 2;
        recordEval(
            'EVAL-AGENTS-01',
            'harness-doctor validates Antigravity hooks.json and agent tools frontmatter (catching missing author tools & reviewer write tools)',
            agentsEvalOk,
            agentsEvalOk
                ? 'live valid + poisoned rejected'
                : `liveHooks=${liveHooksErrs.length} legacy=${legacyHooksErrs.length} liveAgents=${liveAgentsErrs.length} badAgents=${badAgentsErrs.length}`
        );

        // EVAL-PROVE-01: assertion-inversion transform flips (and un-flips `.not`) deterministically
        const { mutateSource } = await import(path.join(repoRoot, 'scripts', 'prove-tests.mjs'));
        const mutated = mutateSource(
            [
                "test('[A-B-001] x', async () => { expect(1).toBe(1); expect(2).not.toBe(3); await expect.poll(() => 1).toEqual(1); });",
                "test('[A-B-002] y', async () => { helper(); });",
            ].join('\n')
        );
        const proveOk =
            mutated.flips === 3 &&
            mutated.perTest.get('[A-B-001] x') === 3 &&
            mutated.perTest.get('[A-B-002] y') === 0 &&
            mutated.mutated.includes('expect(1).not.toBe(1)') &&
            mutated.mutated.includes('expect(2).toBe(3)') &&
            mutated.mutated.includes('.not.toEqual(1)');
        recordEval(
            'EVAL-PROVE-01',
            'test:prove mutation transform inverts every expect() matcher and reports unprovable tests',
            proveOk,
            proveOk ? 'flips=3' : `flips=${mutated.flips}`
        );
        const proveProd = spawnSync(
            'node',
            ['scripts/prove-tests.mjs', 'tests/api/infra/slot-lease.positive.api.spec.ts', '--env=prod'],
            {
                cwd: repoRoot,
                encoding: 'utf8',
                timeout: 20_000,
            }
        );
        recordEval(
            'EVAL-PROVE-02',
            'test:prove refuses --env=prod before running anything',
            proveProd.status === 1 && /SAFETY BLOCK/.test(proveProd.stderr),
            `exit=${proveProd.status}`
        );

        // EVAL-SCAFFOLD-01: scaffold generates split specs + support + README, refuses overwrite and bad args
        const scaffoldRoot = path.join(tmpRoot, 'scaffold-out');
        const scaffoldArgs = [
            'scripts/scaffold-spec.mjs',
            '--layer=api',
            '--project=dsb',
            '--feature=eval-demo',
            '--issue=99999',
            `--root=${scaffoldRoot}`,
        ];
        const first = spawnSync('node', scaffoldArgs, { cwd: repoRoot, encoding: 'utf8', timeout: 20_000 });
        const again = spawnSync('node', scaffoldArgs, { cwd: repoRoot, encoding: 'utf8', timeout: 20_000 });
        const badArg = spawnSync(
            'node',
            ['scripts/scaffold-spec.mjs', '--layer=api', '--project=dsb', '--feature=Bad_Name', '--issue=1'],
            {
                cwd: repoRoot,
                encoding: 'utf8',
                timeout: 20_000,
            }
        );
        const featDir = path.join(scaffoldRoot, 'tests', 'api', 'dsb', 'eval-demo');
        const posFile = path.join(featDir, 'eval-demo.positive.api.spec.ts');
        const posText = fs.existsSync(posFile) ? fs.readFileSync(posFile, 'utf8') : '';
        const scaffoldOk =
            first.status === 0 &&
            fs.existsSync(path.join(featDir, 'eval-demo.negative.api.spec.ts')) &&
            fs.existsSync(path.join(featDir, 'support', 'eval-demo.api.support.ts')) &&
            fs.existsSync(path.join(featDir, 'README.md')) &&
            posText.includes('https://redmine.eco-n-tech.co.uk/issues/99999') &&
            posText.includes('[DSB-EVAL-001]') &&
            posText.includes("'@dsb_crm_api'") &&
            posText.includes("'@mutating'") &&
            again.status === 1 &&
            badArg.status === 1;
        recordEval(
            'EVAL-SCAFFOLD-01',
            'scaffold:spec generates compliant split specs/support/README and refuses overwrite or malformed args',
            scaffoldOk,
            scaffoldOk ? 'api skeleton ok' : `first=${first.status} again=${again.status} bad=${badArg.status}`
        );

        // EVAL-SCAFFOLD-02: a scaffold stub left in committed tests is rejected (NO_SCAFFOLD_TODO)
        const repoTrapDir = path.join(repoRoot, 'tests', 'api', 'ds', 'zz-eval-scaffold-trap');
        const repoTrapFile = path.join(repoTrapDir, 'zz.positive.api.spec.ts');
        try {
            fs.mkdirSync(repoTrapDir, { recursive: true });
            fs.writeFileSync(repoTrapFile, posText.replace(/DSB/g, 'DS'), 'utf8');
            const trap = runCmd('node', ['scripts/audit-tests.mjs', repoTrapFile]);
            recordEval(
                'EVAL-SCAFFOLD-02',
                'audit-tests rejects committed scaffold placeholders (NO_SCAFFOLD_TODO)',
                trap.status === 1 && trap.combined.includes('NO_SCAFFOLD_TODO'),
                trap.combined.includes('NO_SCAFFOLD_TODO') ? `exit=${trap.status}` : trap.combined.trim().slice(0, 140)
            );
        } finally {
            fs.rmSync(repoTrapDir, { recursive: true, force: true });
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

    // 2b. Plan Verifier Dataset Matrix & 3-Stage Sequence Gate
    const shallowDatasetPlan = path.join(tmpRoot, 'shallow-dataset-plan.md');
    fs.writeFileSync(
        shallowDatasetPlan,
        [
            '# #99999 — Shallow Dataset Plan',
            '> **Source of Truth:** Redmine [#99999](https://redmine.eco-n-tech.co.uk/issues/99999)',
            '> **Plan Mode:** `FULL`',
            '> **Plan Status:** `READY`',
            '## 1. Requirements Checklist',
            '- [ ] R1: Verify filter',
            '## 2. Dataset & Setup Architecture',
            '- Just use one contractor.',
            '## 3. Implementation Plan',
            '### Goals',
            '- Test filter',
            '### Non-Goals',
            '- Out of scope item',
            '### Verified Facts (Evidence Ledger)',
            '| `GET /api/orders` | `api:lookup` | `VERIFIED` |',
            '### Architectural Trade-offs',
            '- Option A (Chosen): Data-driven',
            '- Option B (Rejected): Hardcoded',
            '### Implementation Tasks',
            '- [ ] Run `npm run verify`',
            '### Review Focus',
            '1. Failure mode 1',
            '## 4. Test List',
            '| ID | File | Tags | Dataset | Scenario | Cleanup |',
            '| :--- | :--- | :--- | :--- | :--- | :--- |',
            '| `API-TMP-001` | `tmp.positive.api.spec.ts` | `@ds_api` | `D1` | Check | None |',
        ].join('\n'),
        'utf8'
    );
    const shallowRes = runCmd('node', [
        '.agents/skills/zero-trust-planning/scripts/verify-plan.mjs',
        shallowDatasetPlan,
    ]);
    const shallowCaught =
        shallowRes.status !== 0 &&
        shallowRes.combined.includes('MISSING_DATASET_MATRIX') &&
        shallowRes.combined.includes('MISSING_EXECUTION_SEQUENCE');
    recordEval(
        'EVAL-PLAN-02',
        'verify-plan catches FULL plan missing Dataset Matrix table and 3-Stage Execution Sequence (Stage A -> B -> C)',
        shallowCaught,
        `exit=${shallowRes.status}`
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

    // 5. Heuristic Selector Prod Safety Trap & Reverse-Import Dependency Resolution
    const selProdRes = runCmd('node', ['scripts/select-affected-tests.mjs', '--env=prod']);
    recordEval(
        'EVAL-SEC-02',
        'select-affected-tests blocks --env=prod automated execution',
        selProdRes.status !== 0 && selProdRes.combined.includes('SAFETY BLOCK'),
        `exit=${selProdRes.status}`
    );

    const selDepRes = runCmd('node', [
        'scripts/select-affected-tests.mjs',
        '--env=dev',
        '--files=tests/api/infra/support/orchestrator-v2.positive.api.support.ts',
        '--max-dependent=5',
        '--json',
    ]);
    const selTwoHopRes = runCmd('node', [
        'scripts/select-affected-tests.mjs',
        '--env=dev',
        '--files=shared/api/ds/schemas/contractor.schema.ts',
        '--max-dependent=5',
        '--json',
    ]);
    let selDepOk = false;
    let selDepDetail = `exit=${selDepRes.status}/${selTwoHopRes.status}`;
    if (selDepRes.status === 0 && selTwoHopRes.status === 0) {
        const selDepJson = JSON.parse(selDepRes.stdout);
        const selTwoHopJson = JSON.parse(selTwoHopRes.stdout);
        const hop1Ok =
            Array.isArray(selDepJson.dependentSpecs) &&
            selDepJson.dependentSpecs.includes('tests/api/infra/orchestrator-v2.positive.api.spec.ts');
        const hop2Ok =
            Array.isArray(selTwoHopJson.dependentSpecs) &&
            selTwoHopJson.dependentSpecs.some((s) => s.startsWith('tests/api/ds/'));
        selDepOk = hop1Ok && hop2Ok;
        selDepDetail = `hop1=${JSON.stringify(selDepJson.dependentSpecs)} hop2=${JSON.stringify(selTwoHopJson.dependentSpecs)}`;
    }
    recordEval(
        'EVAL-SEL-01',
        'select-affected-tests resolves dependent .spec.ts files via reverse-import graph when support/ changes',
        selDepOk,
        selDepDetail
    );

    // 6. Python Orchestrator Core Pure-Logic Evals (Path Claims, Two-Strike, Policy Guard, Read-Only, Model Routing, Isolated Sync, Syntax)
    const pyEvalScript = `
import ast, importlib.util, json, subprocess, sys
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

# Disjoint path claims must pass & directional containment must reject parent escape (including web-qa split)
disjoint_errs = core.validate_parallel_path_claims([
    {"name": "w1", "author": "admin-api-qa", "paths": ["tests/api/dsb"], "subtask": "API"},
    {"name": "w2", "author": "web-qa", "paths": ["tests/web/dsb"], "subtask": "Web"},
    {"name": "w3", "author": "mobile-qa", "paths": ["tests/mobile/ds"], "subtask": "Mobile"},
])
dir_ok = core.path_within_claim("tests/api/ds/foo.spec.ts", "tests/api/ds") and not core.path_within_claim("tests/api", "tests/api/ds/foo.spec.ts")
valid_authors = core.get_valid_authors(core.load_harness_config(Path(".")))
web_qa_ok = "web-qa" in valid_authors and "admin-api-qa" in valid_authors and "mobile-qa" in valid_authors
checks.append(("EVAL-PY-02", "validate_parallel_path_claims accepts disjoint api/web/mobile fan-out and registers web-qa", len(disjoint_errs) == 0 and dir_ok and web_qa_ok, f"errs={disjoint_errs} authors={sorted(valid_authors)}"))

# Policy guard must block prod, evasion, substitution & destructive commands + run_id traversal
blocked_all = True
for bad_cmd in [
    "TEST_ENV=prod npm run test:api",
    "TEST_ENV='pro''d' npm run test:api",
    "npm run run:tests -- --env=prod",
    "ALLOW_PROD_MUTATIONS=true npm run test:api",
    "npm run test:prod:smoke",
    "git push origin main",
    "git reset --hard HEAD",
    "git clean -fd",
    "eval 'rm -rf /tmp/x'",
    "echo $(whoami)",
    "echo \`whoami\`",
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
checks.append(("EVAL-PY-03", "assert_safe_command blocks prod/evasion/destructive cmds and validate_run_id blocks traversal", blocked_all and traversal_blocked, "checked 11 unsafe cmds + traversal"))

# shell=False runner blocks unquoted metacharacters and executes safe && + ENV chains
meta_blocked = False
try:
    core.run_safe_command("python3 -c 'print(1)'; echo injected")
except ValueError:
    meta_blocked = True
rc_chain, out_chain = core.run_safe_command("FOO_EVAL=ok python3 -c 'import os; print(os.environ.get(chr(70)+chr(79)+chr(79)+chr(95)+chr(69)+chr(86)+chr(65)+chr(76)))' && python3 -c 'print(12345)'")
checks.append(("EVAL-PY-04", "run_safe_command (shell=False) blocks metacharacters and runs safe ENV + && chains", meta_blocked and rc_chain == 0 and "ok" in out_chain and "12345" in out_chain, "metachar blocked + env/&& ok"))

# Two-Strike failure normalization & circuit breaker
h1 = core.normalize_failure_signature("CODE_GATE", "Error at 2026-12-01T10:00:00Z took 412ms in a1b2c3d4")
h2 = core.normalize_failure_signature("CODE_GATE", "Error at 2026-12-01T10:05:12Z took 988ms in deadbeef")
breaker_ok = (h1 == h2) and core.should_trip_circuit_breaker([h1, h2], threshold=2) and not core.should_trip_circuit_breaker([h1, "different"], threshold=2)
checks.append(("EVAL-PY-05", "Two-Strike normalizes timestamps/durations and trips on repeated hash", breaker_ok, f"h1={h1} h2={h2}"))

# Read-only violation detection (file mutation + HEAD commit bypass)
base_d = {"digest": "aaa", "head": "h1", "staged_diff_sha256": "s1", "file_hashes": {}}
ok_same, _ = core.verify_readonly_unchanged(base_d, dict(base_d), "Phase 0")
ok_diff, msg_diff = core.verify_readonly_unchanged(base_d, {"digest": "bbb", "head": "h2", "staged_diff_sha256": "s1", "file_hashes": {}}, "Phase 0")
checks.append(("EVAL-PY-06", "verify_readonly_unchanged detects silent file mutation and HEAD commit bypass", ok_same and (not ok_diff) and ("READONLY_VIOLATION" in msg_diff) and ("head_changed=True" in msg_diff), msg_diff))

# Structured blockers taxonomy + canonical Two-Strike signature
b_struct = core.normalize_blocker({"code": "WEAK_ASSERTION", "file": "tests/a.spec.ts", "reason": "Uses <= 1"})
b_legacy = core.normalize_blocker("[WEAK_ASSERTION] tests/a.spec.ts: Uses <= 1")
sig_struct = core.review_blockers_signature([b_struct])
sig_legacy = core.review_blockers_signature([b_legacy])
checks.append(("EVAL-PY-07", "normalize_blocker & review_blockers_signature produce identical canonical hash for structured/legacy blockers", b_struct["code"] == "WEAK_ASSERTION" and sig_struct == sig_legacy, f"sig={sig_struct}"))

# Phase model routing + TraceRecorder GenAI token/cost telemetry
cfg_m = {"models": {"grounding": "inherit", "author": "inherit", "author_fix": "flash", "reviewer": "pro"}}
m_g = core.resolve_phase_model(cfg_m, None, "grounding")
m_a1 = core.resolve_phase_model(cfg_m, None, "author", round_num=1)
m_a2 = core.resolve_phase_model(cfg_m, None, "author", round_num=2)
m_r = core.resolve_phase_model(cfg_m, None, "reviewer")
tr = core.TraceRecorder("eval-trace")
sp = tr.start_span("Phase 3 — Review")
tr.record_llm_usage(sp, m_r, 4000, 1000)
tr.end_span(sp, "OK")
u = tr.token_usage_summary()
routing_ok = (m_g is None and m_a1 is None and m_a2 == "flash" and m_r == "pro" and u["total_tokens"] == 5000 and u["estimated_cost_usd"] > 0)
checks.append(("EVAL-PY-08", "resolve_phase_model routes tiers per phase/round and TraceRecorder tracks GenAI token/cost telemetry", routing_ok, f"tokens={u['total_tokens']} cost=\${u['estimated_cost_usd']}"))

# Isolated worker workspace sync (valid claim merge + out-of-claim rejection)
tmp_base = Path(${JSON.stringify(tmpRoot)})
repo_base = tmp_base / "base-repo"
worker_repo = tmp_base / "worker-repo"
repo_base.mkdir(parents=True, exist_ok=True)
subprocess.run(["git", "init", "-q"], cwd=repo_base, check=True)
subprocess.run(["git", "config", "user.email", "eval@local"], cwd=repo_base, check=True)
subprocess.run(["git", "config", "user.name", "eval"], cwd=repo_base, check=True)
(repo_base / "README.md").write_text("# eval\\n", encoding="utf-8")
subprocess.run(["git", "add", "."], cwd=repo_base, check=True)
subprocess.run(["git", "commit", "-q", "-m", "init"], cwd=repo_base, check=True)
head_sha = core.get_head_sha(repo_base)
subprocess.run(["git", "clone", "-q", str(repo_base), str(worker_repo)], check=True)
(worker_repo / "tests" / "api").mkdir(parents=True, exist_ok=True)
(worker_repo / "tests" / "api" / "orders.spec.ts").write_text("export const ok = true;\\n", encoding="utf-8")
bad_sync = core.sync_worker_workspace(worker_repo, repo_base, claimed_paths=["tests/web"], base_head=head_sha)
good_sync = core.sync_worker_workspace(worker_repo, repo_base, claimed_paths=["tests/api"], base_head=head_sha)
sync_ok = (not bad_sync["ok"] and len(bad_sync["violations"]) == 1 and good_sync["ok"] and (repo_base / "tests" / "api" / "orders.spec.ts").exists())
checks.append(("EVAL-PY-09", "sync_worker_workspace rejects out-of-claim edits and merges valid claimed files", sync_ok, "blocked out-of-claim + merged valid claim"))

# Pre-flight validation of extra_test_cmd (blocks bad Playwright --project & unsupported run:tests --grep)
bad_proj_err = core.validate_extra_test_cmd("npx playwright test --config=./config/playwright.config.ts --project=api-tests", Path("."))
bad_bin_proj_err = core.validate_extra_test_cmd("./node_modules/.bin/playwright test --project=api-tests", Path("."))
bad_flag_err = core.validate_extra_test_cmd("npm run run:tests -- --env=dev --grep @smoke", Path("."))
good_pw_err = core.validate_extra_test_cmd("npx playwright test --config=./config/playwright.config.ts --project=api tests/api/infra", Path("."))
good_rt_err = core.validate_extra_test_cmd("npm run run:tests -- --env=dev --tag=@smoke", Path("."))
val_cmd_ok = bool(bad_proj_err) and bool(bad_bin_proj_err) and bool(bad_flag_err) and (good_pw_err is None) and (good_rt_err is None)
checks.append(("EVAL-PY-10", "validate_extra_test_cmd blocks unknown --project and unsupported run:tests flags before LLM launch", val_cmd_ok, f"bad_proj={bool(bad_proj_err)} bad_bin={bool(bad_bin_proj_err)} bad_flag={bool(bad_flag_err)}"))

# Fast-fail detection of blocked author (status=BLOCKED, missing-tools summary, or 0 changes in Round 1)
d_same = {"digest": "aaa"}
d_diff = {"digest": "bbb"}
blk_status = core.detect_author_blocked({"status": "BLOCKED", "blocker_reason": "no access"}, d_same, d_diff, 1)
blk_tools = core.detect_author_blocked({"status": "DONE", "summary": "Blocked: no write/edit/shell tools available"}, d_same, d_diff, 1)
blk_zero = core.detect_author_blocked({"status": "DONE", "summary": "done"}, d_same, d_same, 1)
blk_ok = core.detect_author_blocked({"status": "DONE", "summary": "updated spec"}, d_same, d_diff, 1)
det_blk_ok = bool(blk_status) and bool(blk_tools) and bool(blk_zero) and (blk_ok is None)
checks.append(("EVAL-PY-11", "detect_author_blocked stops pipeline on BLOCKED status, missing tools, or 0 edits in R1", det_blk_ok, "checked status/tools/zero-edits/normal"))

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
