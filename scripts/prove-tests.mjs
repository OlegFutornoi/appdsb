#!/usr/bin/env node
/**
 * APPDS Proof-of-Strength Runner (`npm run test:prove -- <spec>`).
 *
 * Meta TestGen-LLM style acceptance filter for newly authored Playwright specs (API / Web):
 *   1. FLAKE GATE   — run the spec `--repeat-each=N --retries=0`; require expected>0, 0 failed, 0 flaky, 0 skipped.
 *   2. MUTATION GATE — flip every `expect(...).matcher()` (insert / remove `.not`) in a temporary `.proof-mutant.` copy
 *                      and re-run; every test that contains a flipped assertion MUST FAIL. A surviving test is vacuous.
 *
 * Safety: refuses `prod`; the mutant copy is always deleted. Mobile (WDIO) specs are not supported (need a real iPhone).
 *
 * Usage: node scripts/prove-tests.mjs <spec.ts> [--env=dev|staging] [--repeat=3] [--no-mutate]
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const MATCHERS = new Set([
    'toBe',
    'toEqual',
    'toStrictEqual',
    'toMatchObject',
    'toHaveLength',
    'toContain',
    'toContainEqual',
    'toBeTruthy',
    'toBeFalsy',
    'toBeGreaterThan',
    'toBeGreaterThanOrEqual',
    'toBeLessThan',
    'toBeLessThanOrEqual',
    'toMatch',
    'toHaveProperty',
    'toBeNull',
    'toBeDefined',
    'toBeUndefined',
    'toBeVisible',
    'toBeHidden',
    'toBeEnabled',
    'toBeDisabled',
    'toBeChecked',
    'toHaveText',
    'toContainText',
    'toHaveValue',
    'toHaveURL',
    'toHaveCount',
    'toHaveAttribute',
]);

function rootCalleeText(expr) {
    let cur = expr;
    while (cur) {
        if (ts.isCallExpression(cur)) {
            cur = cur.expression;
        } else if (ts.isPropertyAccessExpression(cur)) {
            if (ts.isIdentifier(cur.expression) && cur.expression.text === 'expect') return `expect.${cur.name.text}`;
            cur = cur.expression;
        } else if (ts.isIdentifier(cur)) {
            return cur.text;
        } else {
            return '';
        }
    }
    return '';
}

function testTitleOf(call) {
    const first = call.arguments[0];
    return first && ts.isStringLiteralLike(first) ? first.text : null;
}

function isTestCall(node) {
    if (!ts.isCallExpression(node) || node.arguments.length < 2) return false;
    const e = node.expression;
    if (ts.isIdentifier(e)) return e.text === 'test' || e.text === 'it';
    if (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression)) {
        return (e.expression.text === 'test' || e.expression.text === 'it') && ['only', 'serial'].includes(e.name.text);
    }
    return false;
}

/**
 * Pure function: returns { mutated, flips, perTest } where `perTest` maps test title -> flipped assertion count.
 */
export function mutateSource(sourceText, fileName = 'spec.ts') {
    const sf = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true);
    const edits = [];
    const perTest = new Map();

    const collect = (node, currentTitle) => {
        let title = currentTitle;
        if (isTestCall(node)) {
            title = testTitleOf(node);
            if (title && !perTest.has(title)) perTest.set(title, 0);
        }
        if (
            ts.isCallExpression(node) &&
            ts.isPropertyAccessExpression(node.expression) &&
            MATCHERS.has(node.expression.name.text)
        ) {
            const prop = node.expression; // `<obj>.matcher`
            const root = rootCalleeText(prop.expression);
            if (root === 'expect' || root.startsWith('expect.')) {
                const obj = prop.expression;
                if (ts.isPropertyAccessExpression(obj) && obj.name.text === 'not') {
                    // remove `.not`
                    edits.push({ start: obj.expression.getEnd(), end: obj.getEnd(), text: '' });
                } else {
                    // insert `.not` right before `.matcher`
                    edits.push({ start: prop.expression.getEnd(), end: prop.expression.getEnd(), text: '.not' });
                }
                if (title) perTest.set(title, (perTest.get(title) || 0) + 1);
            }
        }
        ts.forEachChild(node, (child) => collect(child, title));
    };
    collect(sf, null);

    const sorted = [...edits].sort((a, b) => b.start - a.start);
    let mutated = sourceText;
    for (const e of sorted) {
        mutated = mutated.slice(0, e.start) + e.text + mutated.slice(e.end);
    }
    return { mutated, flips: edits.length, perTest };
}

function collectResults(report) {
    const out = new Map(); // title -> { passed, failed, skipped }
    const walkSuite = (suite) => {
        for (const spec of suite.specs || []) {
            const entry = out.get(spec.title) || { passed: 0, failed: 0, skipped: 0 };
            for (const t of spec.tests || []) {
                for (const r of t.results || []) {
                    if (r.status === 'passed') entry.passed += 1;
                    else if (r.status === 'skipped') entry.skipped += 1;
                    else entry.failed += 1;
                }
                if ((t.results || []).length === 0) entry.skipped += 1;
            }
            out.set(spec.title, entry);
        }
        for (const child of suite.suites || []) walkSuite(child);
    };
    for (const s of report.suites || []) walkSuite(s);
    return out;
}

function projectFor(rel) {
    if (rel.startsWith('tests/api/')) return 'api';
    if (/^tests\/web\/[^/]+\/crm\//.test(rel)) return 'crm';
    if (/^tests\/web\/[^/]+\/hr\//.test(rel)) return 'hr';
    return null;
}

function runPlaywright({ repoRoot, project, specRel, env, repeat, jsonFile }) {
    const res = spawnSync(
        'npx',
        [
            'playwright',
            'test',
            '--config=./config/playwright.config.ts',
            `--project=${project}`,
            specRel,
            `--repeat-each=${repeat}`,
            '--retries=0',
            '--forbid-only',
            '--reporter=json',
        ],
        {
            cwd: repoRoot,
            encoding: 'utf8',
            env: { ...process.env, TEST_ENV: env, PLAYWRIGHT_JSON_OUTPUT_NAME: jsonFile },
            maxBuffer: 64 * 1024 * 1024,
        }
    );
    let report;
    try {
        report = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
    } catch (err) {
        report = null;
        if (process.env.DEBUG) process.stderr.write(`[test:prove] report read failed: ${String(err)}\n`);
    }
    return { status: res.status ?? 1, report, stderr: res.stderr || '' };
}

function run() {
    const argv = process.argv.slice(2);
    const specArg = argv.find((a) => !a.startsWith('--'));
    const opt = (name, dflt) => {
        const hit = argv.find((a) => a.startsWith(`--${name}=`));
        return hit ? hit.slice(name.length + 3) : dflt;
    };
    const env = String(opt('env', 'dev')).toLowerCase();
    const repeat = Number.parseInt(opt('repeat', '3'), 10);
    const mutate = !argv.includes('--no-mutate');
    const repoRoot = process.cwd();

    if (!specArg) {
        console.error('Usage: node scripts/prove-tests.mjs <spec.ts> [--env=dev|staging] [--repeat=3] [--no-mutate]');
        return 1;
    }
    if (env === 'prod' || !['dev', 'staging'].includes(env)) {
        console.error(
            `[test:prove] SAFETY BLOCK: --env must be dev|staging (got "${env}"). Mutation runs never touch prod.`
        );
        return 1;
    }
    if (!Number.isInteger(repeat) || repeat < 2 || repeat > 10) {
        console.error('[test:prove] --repeat must be an integer in 2..10.');
        return 1;
    }

    const specAbs = path.resolve(repoRoot, specArg);
    const specRel = path.relative(repoRoot, specAbs).split(path.sep).join('/');
    if (!fs.existsSync(specAbs) || !/\.(api|web)\.spec\.ts$/.test(specRel)) {
        console.error(
            `[test:prove] Unsupported/missing spec "${specRel}". Only Playwright *.api.spec.ts / *.web.spec.ts (mobile needs a real iPhone).`
        );
        return 1;
    }
    const project = projectFor(specRel);
    if (!project) {
        console.error(`[test:prove] Cannot map "${specRel}" to a Playwright project.`);
        return 1;
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'appds-prove-'));
    const mutantAbs = specAbs.replace(/\.(api|web)\.spec\.ts$/, '.proof-mutant.$1.spec.ts');
    const mutantRel = path.relative(repoRoot, mutantAbs).split(path.sep).join('/');

    try {
        // 1. FLAKE GATE
        const baseJson = path.join(tmpDir, 'base.json');
        const base = runPlaywright({ repoRoot, project, specRel, env, repeat, jsonFile: baseJson });
        if (!base.report) {
            console.error(`[test:prove] FAIL: no Playwright report produced.\n${base.stderr.slice(-800)}`);
            return 1;
        }
        const st = base.report.stats || {};
        console.log(
            `[test:prove] Flake gate (x${repeat}, env=${env}): expected=${st.expected} unexpected=${st.unexpected} flaky=${st.flaky} skipped=${st.skipped}`
        );
        if (!(st.expected > 0) || st.unexpected > 0 || st.flaky > 0 || st.skipped > 0) {
            console.error(
                '[test:prove] FAIL: spec is not green & stable (need expected>0, unexpected=0, flaky=0, skipped=0).'
            );
            return 1;
        }

        if (!mutate) {
            console.log('[test:prove] PASS (flake gate only; --no-mutate).');
            return 0;
        }

        // 2. MUTATION GATE
        const source = fs.readFileSync(specAbs, 'utf8');
        const { mutated, flips, perTest } = mutateSource(source, specRel);
        if (flips === 0) {
            console.error(
                '[test:prove] FAIL: no flippable expect(...) assertions found — spec cannot prove it detects a broken feature.'
            );
            return 1;
        }
        fs.writeFileSync(mutantAbs, mutated, 'utf8');
        const mutJson = path.join(tmpDir, 'mutant.json');
        const mut = runPlaywright({ repoRoot, project, specRel: mutantRel, env, repeat: 1, jsonFile: mutJson });
        if (!mut.report) {
            console.error(`[test:prove] FAIL: no mutant report produced.\n${mut.stderr.slice(-800)}`);
            return 1;
        }
        const results = collectResults(mut.report);
        const survivors = [];
        const unproven = [];
        for (const [title, count] of perTest) {
            if (count === 0) {
                unproven.push(title);
                continue;
            }
            const r = results.get(title);
            if (!r || r.passed > 0) survivors.push(title);
        }
        console.log(
            `[test:prove] Mutation gate: ${flips} assertion(s) flipped across ${perTest.size} test(s); survivors=${survivors.length}; unproven(no direct expect)=${unproven.length}`
        );
        for (const t of unproven) console.log(`  ⚠ unproven (no direct expect to flip): ${t}`);
        if (survivors.length > 0) {
            for (const t of survivors) console.error(`  ✖ SURVIVED mutation (vacuous test): ${t}`);
            console.error('[test:prove] FAIL: tests above still PASS after every assertion was inverted.');
            return 1;
        }
        console.log('[test:prove] PASS: stable and every asserting test dies under assertion inversion.');
        return 0;
    } finally {
        fs.rmSync(mutantAbs, { force: true });
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    process.exit(run());
}
