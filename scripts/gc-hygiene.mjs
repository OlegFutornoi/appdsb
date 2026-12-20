#!/usr/bin/env node
/**
 * APPDS Garbage-Collection & Repository Hygiene Scanner (`npm run gc:check` / `npm run gc:fix`).
 *
 * Scans for completed/stale active plans (with `--fix` auto-archiving completed plans older than 7d),
 * stale OpenAPI caches, orphaned `.tmp-*` dirs in `tests/` & `shared/`,
 * high-flake quarantined tests (matching `flake-tracker.mjs` `entry.runs`),
 * and missing README files in feature spec folders.
 *
 * Usage:
 *   node scripts/gc-hygiene.mjs [--json] [--strict] [--fix] [--archive-days=7] [--stale-plan-days=14] [--openapi-max-hours=72]
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const repoRoot = process.cwd();
const argv = process.argv.slice(2);

let outputJson = false;
let strictMode = false;
let fixMode = false;
let archiveDays = 7;
let stalePlanDays = 14;
let openapiMaxHours = 72;

for (const arg of argv) {
    if (arg === '--json') {
        outputJson = true;
    } else if (arg === '--strict') {
        strictMode = true;
    } else if (arg === '--fix') {
        fixMode = true;
    } else if (arg === '--help' || arg === '-h') {
        console.log(
            'Usage: node scripts/gc-hygiene.mjs [--json] [--strict] [--fix] [--archive-days=7] [--stale-plan-days=14] [--openapi-max-hours=72]'
        );
        process.exit(0);
    } else if (arg === '--fix-plans') {
        // Handled in done-plans retention cleanup
    } else if (arg.startsWith('--archive-days=')) {
        archiveDays = Number.parseInt(arg.slice('--archive-days='.length), 10) || 7;
    } else if (arg.startsWith('--stale-plan-days=')) {
        stalePlanDays = Number.parseInt(arg.slice('--stale-plan-days='.length), 10) || 14;
    } else if (arg.startsWith('--openapi-max-hours=')) {
        openapiMaxHours = Number.parseInt(arg.slice('--openapi-max-hours='.length), 10) || 72;
    } else {
        console.error(`[gc-hygiene] Unknown argument "${arg}".`);
        process.exit(1);
    }
}

const findings = [];
const nowMs = Date.now();

function addFinding(severity, category, target, message) {
    findings.push({ severity, category, target, message });
}

function getPlanLastTouchedMs(relPath, fullPath, entryName) {
    try {
        const tsOut = execFileSync('git', ['log', '-1', '--format=%ct', '--', relPath], {
            cwd: repoRoot,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
        }).trim();
        const epochSec = Number.parseInt(tsOut, 10);
        if (Number.isFinite(epochSec) && epochSec > 0) {
            return epochSec * 1000;
        }
    } catch (err) {
        if (!outputJson) {
            console.warn(
                `[gc-hygiene] git log timestamp unavailable for ${relPath} (${err instanceof Error ? err.message : String(err)}); falling back to filename/mtime.`
            );
        }
    }
    const dateMatch = entryName.match(/^(\d{4})-(\d{2})-(\d{2})-/);
    if (dateMatch) {
        const parsed = Date.parse(`${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}T00:00:00Z`);
        if (Number.isFinite(parsed)) return parsed;
    }
    return fs.statSync(fullPath).mtimeMs;
}

// 1. Active plans hygiene (completed plans not archived, or stale plans)
// Supports both task-folder format (`plans/active/task-<id>/plan.md`) and legacy flat (`plans/active/task-<id>.md`).
const activePlansDir = path.join(repoRoot, 'plans/active');
if (fs.existsSync(activePlansDir)) {
    const planTargets = [];
    for (const dirent of fs.readdirSync(activePlansDir, { withFileTypes: true })) {
        if (dirent.isDirectory() && !dirent.name.startsWith('.')) {
            const folderPlan = path.join(activePlansDir, dirent.name, 'plan.md');
            if (fs.existsSync(folderPlan)) {
                planTargets.push({
                    entryName: dirent.name,
                    rel: `plans/active/${dirent.name}/plan.md`,
                    fullPath: folderPlan,
                    deleteTarget: path.join(activePlansDir, dirent.name),
                    isFolder: true,
                });
            }
        } else if (dirent.isFile() && dirent.name.endsWith('.md')) {
            planTargets.push({
                entryName: dirent.name,
                rel: `plans/active/${dirent.name}`,
                fullPath: path.join(activePlansDir, dirent.name),
                deleteTarget: path.join(activePlansDir, dirent.name),
                isFolder: false,
            });
        }
    }

    for (const target of planTargets) {
        const { entryName, rel, fullPath, deleteTarget, isFolder } = target;
        const lastTouchedMs = getPlanLastTouchedMs(rel, fullPath, entryName);
        const ageDays = Math.max(0, (nowMs - lastTouchedMs) / (1000 * 60 * 60 * 24));
        const text = fs.readFileSync(fullPath, 'utf8');
        const done = (text.match(/^\s*-\s*\[[xX]\]\s+/gm) || []).length;
        const open = (text.match(/^\s*-\s*\[\s\]\s+/gm) || []).length;

        const taskId =
            entryName.match(/(?:^|[-_])task-(\d{3,6})(?:\.md)?$/i)?.[1] ||
            entryName.replace(/^\d{4}-\d{2}-\d{2}-/, '').match(/\b(\d{3,6})\b/)?.[1] ||
            text.match(/^#\s+#?(\d{3,6})\b/m)?.[1] ||
            null;
        let isMergedToMain = false;
        if (taskId) {
            try {
                const mergedLog = execFileSync(
                    'git',
                    [
                        'log',
                        '-n',
                        '1',
                        '--extended-regexp',
                        `--grep=(^|[^0-9])(task-|#)${taskId}([^0-9]|$)`,
                        '--format=%H',
                        'main',
                    ],
                    { cwd: repoRoot, encoding: 'utf8' }
                ).trim();
                isMergedToMain = Boolean(mergedLog);
            } catch {
                isMergedToMain = false;
            }
        }

        const removePlan = () => {
            if (isFolder) {
                fs.rmSync(deleteTarget, { recursive: true, force: true });
            } else {
                fs.unlinkSync(deleteTarget);
            }
        };

        if (isMergedToMain) {
            if (process.argv.includes('--fix-plans') || fixMode) {
                removePlan();
                addFinding('warn', 'deleted-plan', rel, `Auto-deleted merged plan (Merged to main #${taskId}).`);
            } else {
                addFinding('warn', 'completed-plan', rel, `Merged to main (#${taskId}) — ready to delete.`);
            }
        } else if (done > 0 && open === 0 && ageDays > archiveDays) {
            if (fixMode) {
                removePlan();
                addFinding(
                    'warn',
                    'deleted-plan',
                    rel,
                    `Auto-deleted completed plan (Completed ${ageDays.toFixed(1)}d > ${archiveDays}d).`
                );
            } else {
                addFinding('warn', 'completed-plan', rel, `All ${done} checkboxes are [x] — ready to delete.`);
            }
        } else if (ageDays > stalePlanDays) {
            addFinding(
                'warn',
                'stale-plan',
                rel,
                `Untouched for ${ageDays.toFixed(1)}d (> ${stalePlanDays}d) with ${open} open step(s).`
            );
        }
    }
}

// 2. OpenAPI cache freshness (reads from aqa-harness.config.json when configured)
let configuredCaches = ['docs/api/.cache/ds-openapi.json', 'docs/api/.cache/dsb-openapi.json'];
const harnessCfgPath = path.join(repoRoot, 'aqa-harness.config.json');
if (fs.existsSync(harnessCfgPath)) {
    try {
        const cfg = JSON.parse(fs.readFileSync(harnessCfgPath, 'utf8'));
        const parsed = (cfg.openapi?.caches || []).map((c) => (typeof c === 'string' ? c : c.path)).filter(Boolean);
        if (parsed.length > 0) configuredCaches = parsed;
    } catch (err) {
        addFinding(
            'warn',
            'invalid-harness-config',
            'aqa-harness.config.json',
            `Failed to parse JSON: ${err instanceof Error ? err.message : String(err)}`
        );
    }
}
for (const cacheRel of configuredCaches) {
    const fullPath = path.join(repoRoot, cacheRel);
    if (!fs.existsSync(fullPath)) continue;
    const ageHours = (nowMs - fs.statSync(fullPath).mtimeMs) / (1000 * 60 * 60);
    if (ageHours > openapiMaxHours) {
        addFinding(
            'warn',
            'stale-openapi',
            cacheRel,
            `OpenAPI cache is ${ageHours.toFixed(1)}h old (> ${openapiMaxHours}h). Run npm run api:sync -- --refresh.`
        );
    }
}

// 3. Orphaned temp directories inside tests/ and shared/
function scanOrphanTmp(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (entry.name.startsWith('.tmp-')) {
                addFinding('error', 'orphan-tmp', path.relative(repoRoot, full), 'Orphaned temporary directory.');
            } else {
                scanOrphanTmp(full);
            }
        }
    }
}
scanOrphanTmp(path.join(repoRoot, 'tests'));
scanOrphanTmp(path.join(repoRoot, 'shared'));

// 4. Feature spec folders missing README.md
function scanSpecReadmes(dir) {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const hasSpec = entries.some((e) => e.isFile() && e.name.endsWith('.spec.ts'));
    const hasReadme = entries.some((e) => e.isFile() && e.name.toLowerCase() === 'readme.md');
    if (hasSpec && !hasReadme) {
        addFinding(
            'error',
            'missing-readme',
            path.relative(repoRoot, dir),
            'Spec folder contains *.spec.ts without README.md.'
        );
    }
    for (const e of entries) {
        if (e.isDirectory() && !e.name.startsWith('.')) {
            scanSpecReadmes(path.join(dir, e.name));
        }
    }
}
scanSpecReadmes(path.join(repoRoot, 'tests'));

// 5. Quarantined flakes check (real flake-tracker.mjs contract: entry.runs)
const flakePath = path.join(repoRoot, 'logs/flake-history.json');
if (fs.existsSync(flakePath)) {
    try {
        const data = JSON.parse(fs.readFileSync(flakePath, 'utf8'));
        for (const [id, entry] of Object.entries(data?.tests || {})) {
            const runs = Array.isArray(entry?.runs) ? entry.runs : [];
            if (runs.length < 3) continue;
            const bad = runs.filter((h) => h.outcome === 'flaky' || h.outcome === 'failed').length;
            const rate = (bad / runs.length) * 100;
            if (rate >= 40) {
                addFinding(
                    'warn',
                    'flake-quarantine',
                    id,
                    `High flake/fail rate ${rate.toFixed(1)}% (${bad}/${runs.length} runs) — triage or quarantine.`
                );
            }
        }
    } catch (err) {
        addFinding(
            'warn',
            'corrupt-flake-history',
            'logs/flake-history.json',
            `Malformed JSON in flake history: ${err instanceof Error ? err.message : String(err)}`
        );
    }
}

const errorCount = findings.filter((f) => f.severity === 'error').length;
const warnCount = findings.filter((f) => f.severity === 'warn').length;

const report = {
    checkedAt: new Date().toISOString(),
    errorCount,
    warnCount,
    status: errorCount > 0 || (strictMode && warnCount > 0) ? 'FAIL' : 'PASS',
    findings,
};

if (outputJson) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
    console.log('\nAPPDS GC & Repository Hygiene Report');
    console.log(`Errors: ${errorCount} | Warnings: ${warnCount} | Status: ${report.status}`);
    console.log('─'.repeat(64));
    if (findings.length === 0) {
        console.log('Repository is clean (0 hygiene findings).');
    } else {
        for (const f of findings) {
            const icon = f.severity === 'error' ? '✖' : '⚠';
            console.log(`  ${icon} [${f.category}] ${f.target} — ${f.message}`);
        }
    }
}

process.exitCode = report.status === 'FAIL' ? 1 : 0;
