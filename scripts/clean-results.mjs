#!/usr/bin/env node
/**
 * Records flake metrics from `allure-results/` (via `flake-tracker.mjs`)
 * and cleans temporary Allure artifacts (`allure-results/`, `allure-report/`).
 *
 * Usage:
 *   node scripts/clean-results.mjs [--keep-report] [--no-record]
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const repoRoot = process.cwd();
const argv = process.argv.slice(2);
const keepReport = argv.includes('--keep-report');
const skipRecord = argv.includes('--no-record');

const allureResultsDir = path.join(repoRoot, 'allure-results');
const allureReportDir = path.join(repoRoot, 'allure-report');

function countFiles(dirPath) {
    if (!fs.existsSync(dirPath)) return 0;
    let total = 0;
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
        const full = path.join(dirPath, entry.name);
        total += entry.isDirectory() ? countFiles(full) : 1;
    }
    return total;
}

if (!skipRecord && fs.existsSync(allureResultsDir)) {
    const hasResults = fs.readdirSync(allureResultsDir).some((f) => f.endsWith('-result.json'));
    if (hasResults) {
        try {
            execFileSync(process.execPath, [path.join(repoRoot, 'scripts/flake-tracker.mjs'), 'record'], {
                cwd: repoRoot,
                stdio: 'inherit',
            });
        } catch (err) {
            console.warn(
                `[results:clean] Warning: flake-tracker record failed (${err instanceof Error ? err.message : String(err)}).`
            );
        }
    }
}

const removedResults = countFiles(allureResultsDir);
if (fs.existsSync(allureResultsDir)) {
    fs.rmSync(allureResultsDir, { recursive: true, force: true });
}
fs.mkdirSync(allureResultsDir, { recursive: true });

let removedReport = 0;
if (!keepReport && fs.existsSync(allureReportDir)) {
    removedReport = countFiles(allureReportDir);
    fs.rmSync(allureReportDir, { recursive: true, force: true });
}

console.log(
    `[results:clean] Cleaned allure-results/ (${removedResults} file(s))` +
        (removedReport > 0 ? ` and allure-report/ (${removedReport} file(s))` : '') +
        '.'
);
