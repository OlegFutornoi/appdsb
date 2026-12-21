#!/usr/bin/env node
/**
 * APPDS Definition-of-Done runner (`npm run done -- [--spec=<spec.ts>] [--env=dev|staging] [--skip-prove]`).
 *
 * One command = the single, model-independent completion gate:
 *   format → registry:sync → wiki:sync → verify → [test:infra if shared/config/scripts changed]
 *   → [test:prove on the given Playwright spec: flake gate + mutation gate]
 *
 * Compact output: ✔/✖ per step with the failing tail only. Exit 0 only if every executed step passed.
 * Mobile (WDIO) specs are NOT executed here (real iPhone required) — the runner prints the exact command and
 * reports the spec as "NOT PROVEN", never as passed.
 */

import { spawnSync } from 'node:child_process';
import process from 'node:process';

const argv = process.argv.slice(2);
const opt = (name, dflt = null) => {
    const hit = argv.find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.slice(name.length + 3) : dflt;
};
const spec = opt('spec');
const env = opt('env', 'dev');
const skipProve = argv.includes('--skip-prove');

function sh(cmd, args) {
    const t0 = Date.now();
    const res = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    return { ok: res.status === 0, ms: Date.now() - t0, out: `${res.stdout || ''}\n${res.stderr || ''}`.trim() };
}

const steps = [
    ['format', 'npm', ['run', 'format']],
    ['registry:sync', 'npm', ['run', 'registry:sync']],
    ['wiki:sync', 'npm', ['run', 'wiki:sync']],
    ['verify', 'npm', ['run', 'verify']],
];

const status = sh('git', ['status', '--porcelain=v1', '-uall']).out;
if (/(^|\s)(shared\/|config\/|scripts\/|package\.json|eslint\.config\.mjs|\.github\/)/m.test(status)) {
    steps.push(['test:infra (HIGH_RISK paths changed)', 'npm', ['run', 'test:infra']]);
}

let failed = false;
for (const [label, cmd, args] of steps) {
    const r = sh(cmd, args);
    console.log(`${r.ok ? '✔' : '✖'} ${label} (${(r.ms / 1000).toFixed(1)}s)`);
    if (!r.ok) {
        console.log(r.out.split('\n').slice(-40).join('\n'));
        failed = true;
        break;
    }
}

if (!failed && spec && !skipProve) {
    if (/\.(api|web)\.spec\.ts$/.test(spec)) {
        const r = sh('node', ['scripts/prove-tests.mjs', spec, `--env=${env}`]);
        console.log(`${r.ok ? '✔' : '✖'} test:prove ${spec} (${(r.ms / 1000).toFixed(1)}s)`);
        console.log(r.out.split('\n').slice(-25).join('\n'));
        failed = !r.ok;
    } else {
        console.log(
            `⚠ NOT PROVEN: "${spec}" is a mobile/other spec. Run it on the real iPhone: ` +
                `npx wdio run ./config/wdio.<ds|dsb>.conf.ts --spec ${spec} (repeat ≥3 for flake check).`
        );
    }
} else if (!failed && !spec) {
    console.log('⚠ No --spec given: tests were NOT executed. Pass --spec=<spec.ts> to prove new/changed tests.');
}

console.log(failed ? '\nDONE: FAIL' : '\nDONE: PASS (static gates green)');
process.exit(failed ? 1 : 0);
