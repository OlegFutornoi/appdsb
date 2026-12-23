#!/usr/bin/env node
/**
 * APPDS Orchestrator Telemetry & Fleet Metrics (`npm run report:orchestrator`).
 *
 * Parses persistent run ledger `logs/orchestrator-runs.jsonl` and reports:
 * - Total runs, Pass@1 rate, Overall Pass rate, Circuit-Breaker / NO_GO rates
 * - Average rounds per run, p50/p95 total & per-phase latency
 * - Top Gate failure categories & Reviewer blocker taxonomy
 *
 * Usage:
 *   node scripts/orchestrator-metrics.mjs [--ledger=logs/orchestrator-runs.jsonl] [--last=50] [--json]
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const repoRoot = process.cwd();
const argv = process.argv.slice(2);

let ledgerPath = path.join(repoRoot, 'logs/orchestrator-runs.jsonl');
let lastN = 100;
let outputJson = false;

for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') {
        outputJson = true;
    } else if (arg === '--help' || arg === '-h') {
        console.log('Usage: node scripts/orchestrator-metrics.mjs [--ledger=<path>] [--last=100] [--json]');
        process.exit(0);
    } else if (arg.startsWith('--ledger=')) {
        ledgerPath = path.resolve(repoRoot, arg.slice('--ledger='.length));
    } else if (arg.startsWith('--last=')) {
        const parsedLast = Number.parseInt(arg.slice('--last='.length), 10);
        if (!Number.isInteger(parsedLast) || parsedLast < 1) {
            console.error(
                `[orchestrator-metrics] Invalid --last="${arg.slice('--last='.length)}". Expected positive integer >= 1.`
            );
            process.exit(1);
        }
        lastN = parsedLast;
    } else {
        console.error(`[orchestrator-metrics] Unknown argument "${arg}".`);
        process.exit(1);
    }
}

function percentile(sorted, p) {
    if (sorted.length === 0) return 0;
    const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
    return sorted[Math.max(0, idx)];
}

function readRuns(filePath) {
    if (!fs.existsSync(filePath)) return [];
    const lines = fs
        .readFileSync(filePath, 'utf8')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
    const parsed = [];
    let malformedCount = 0;
    for (const line of lines) {
        try {
            parsed.push(JSON.parse(line));
        } catch (err) {
            malformedCount += 1;
            if (!outputJson) {
                console.warn(
                    `[orchestrator-metrics] Skipping malformed ledger line #${malformedCount}: ${err instanceof Error ? err.message : String(err)}`
                );
            }
        }
    }
    return parsed.slice(-lastN);
}

const runs = readRuns(ledgerPath);
const totalRuns = runs.length;
const passedRuns = runs.filter((r) => r.status === 'PASSED');
const passAt1Runs = runs.filter((r) => r.status === 'PASSED' && Number(r.rounds_used) === 1);
const noGoRuns = runs.filter((r) => r.status === 'BLOCKED_NO_GO');
const breakerRuns = runs.filter((r) => r.status === 'CIRCUIT_BREAKER');
const readonlyViolations = runs.filter((r) => r.status === 'READONLY_VIOLATION');
const budgetExceededRuns = runs.filter((r) => r.status === 'BUDGET_EXCEEDED');

const HARNESS_SETUP_STATUSES = new Set([
    'AUTHOR_BLOCKED',
    'CONFIG_INPUT_ERROR',
    'INFRA_ENV_ERROR',
    'READONLY_VIOLATION',
]);
const PRODUCT_BUG_STATUSES = new Set(['PRODUCT_BUG_SUSPECTED']);
const AGENT_QUALITY_STATUSES = new Set(['TEST_DEFECT', 'CIRCUIT_BREAKER', 'TIMEOUT', 'FAILED', 'BUDGET_EXCEEDED']);

const harnessSetupErrorRuns = runs.filter((r) => HARNESS_SETUP_STATUSES.has(String(r.status || '')));
const productBugRuns = runs.filter((r) => PRODUCT_BUG_STATUSES.has(String(r.status || '')));
const agentQualityFailureRuns = runs.filter((r) => AGENT_QUALITY_STATUSES.has(String(r.status || '')));
const effectiveTotalRuns = Math.max(0, totalRuns - harnessSetupErrorRuns.length - productBugRuns.length);

const durations = runs
    .map((r) => Number(r.total_duration_ms) || 0)
    .filter((d) => d > 0)
    .sort((a, b) => a - b);

const avgRounds =
    totalRuns > 0 ? Number((runs.reduce((acc, r) => acc + (Number(r.rounds_used) || 0), 0) / totalRuns).toFixed(2)) : 0;

let totalTokensSum = 0;
let totalCacheReadTokensSum = 0;
let totalCostUsdSum = 0;
let runsWithUsage = 0;
let exactUsageRuns = 0;

const phaseBuckets = new Map();
const blockerCodeCounts = new Map();
const gateFailureCounts = new Map();

for (const run of runs) {
    if (run.token_usage && typeof run.token_usage === 'object') {
        totalTokensSum += Number(run.token_usage.total_tokens) || 0;
        totalCacheReadTokensSum += Number(run.token_usage.cache_read_tokens) || 0;
        totalCostUsdSum += Number(run.token_usage.estimated_cost_usd) || 0;
        runsWithUsage += 1;
        if (run.token_usage.source === 'exact') exactUsageRuns += 1;
    }

    const timings = run.phase_timings_ms && typeof run.phase_timings_ms === 'object' ? run.phase_timings_ms : {};
    for (const [phaseName, ms] of Object.entries(timings)) {
        const normalizedPhase = phaseName.replace(/Round \d+\/\d+\s*[—-]\s*/i, 'Round — ');
        if (!phaseBuckets.has(normalizedPhase)) phaseBuckets.set(normalizedPhase, []);
        phaseBuckets.get(normalizedPhase).push(Number(ms) || 0);
    }

    for (const b of Array.isArray(run.reviewer_blockers) ? run.reviewer_blockers : []) {
        let key;
        if (b && typeof b === 'object') {
            key = String(b.code || 'OTHER')
                .trim()
                .toUpperCase();
        } else {
            const rawStr = String(b || '').trim();
            const m = rawStr.match(/^\[([A-Z_]+)\]/);
            key = m ? m[1] : rawStr.slice(0, 120);
        }
        if (key) blockerCodeCounts.set(key, (blockerCodeCounts.get(key) || 0) + 1);
    }

    for (const gf of Array.isArray(run.gate_failures) ? run.gate_failures : []) {
        const key = String(gf).trim().slice(0, 120);
        if (key) gateFailureCounts.set(key, (gateFailureCounts.get(key) || 0) + 1);
    }
}

const phaseLatencies = {};
for (const [phaseName, values] of phaseBuckets.entries()) {
    const sorted = [...values].sort((a, b) => a - b);
    phaseLatencies[phaseName] = {
        count: sorted.length,
        p50_ms: percentile(sorted, 50),
        p95_ms: percentile(sorted, 95),
    };
}

const topBlockers = [...blockerCodeCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([reason, count]) => ({ reason, count }));

const topGateFailures = [...gateFailureCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([reason, count]) => ({ reason, count }));

const summary = {
    ledgerPath: path.relative(repoRoot, ledgerPath),
    totalRuns,
    passedCount: passedRuns.length,
    passRatePct: totalRuns > 0 ? Number(((passedRuns.length / totalRuns) * 100).toFixed(1)) : 0,
    effectiveTotalRuns,
    effectivePassRatePct:
        effectiveTotalRuns > 0 ? Number(((passedRuns.length / effectiveTotalRuns) * 100).toFixed(1)) : 0,
    passAt1Count: passAt1Runs.length,
    passAt1RatePct: totalRuns > 0 ? Number(((passAt1Runs.length / totalRuns) * 100).toFixed(1)) : 0,
    blockedNoGoCount: noGoRuns.length,
    circuitBreakerCount: breakerRuns.length,
    readonlyViolationCount: readonlyViolations.length,
    budgetExceededCount: budgetExceededRuns.length,
    failureBreakdown: {
        harnessSetupErrors: harnessSetupErrorRuns.length,
        productBugs: productBugRuns.length,
        agentQualityFailures: agentQualityFailureRuns.length,
    },
    avgRounds,
    tokenUsage: {
        runsWithUsage,
        exactUsageRuns,
        totalTokens: totalTokensSum,
        totalCacheReadTokens: totalCacheReadTokensSum,
        avgTokensPerRun: runsWithUsage > 0 ? Math.round(totalTokensSum / runsWithUsage) : 0,
        totalEstimatedCostUsd: Number(totalCostUsdSum.toFixed(4)),
        avgEstimatedCostUsd: runsWithUsage > 0 ? Number((totalCostUsdSum / runsWithUsage).toFixed(4)) : 0,
    },
    durationMs: {
        p50: percentile(durations, 50),
        p95: percentile(durations, 95),
    },
    phaseLatencies,
    topBlockers,
    topGateFailures,
};

if (outputJson) {
    console.log(JSON.stringify(summary, null, 2));
} else {
    console.log('\nAPPDS Orchestrator Telemetry Report');
    console.log('─'.repeat(64));
    if (totalRuns === 0) {
        console.log(`No orchestrator runs recorded yet (${summary.ledgerPath}).`);
    } else {
        console.log(
            `Runs: ${totalRuns} | Pass Rate: ${summary.passRatePct}% (${summary.passedCount}/${totalRuns}) | Effective Pass Rate: ${summary.effectivePassRatePct}% (${summary.passedCount}/${effectiveTotalRuns}) | Pass@1: ${summary.passAt1RatePct}% (${summary.passAt1Count}/${totalRuns})`
        );
        console.log(
            `Failure Breakdown — Harness/Setup: ${summary.failureBreakdown.harnessSetupErrors} | Product Bugs: ${summary.failureBreakdown.productBugs} | Agent Quality: ${summary.failureBreakdown.agentQualityFailures}`
        );
        console.log(
            `Avg Rounds: ${avgRounds} | NO_GO: ${summary.blockedNoGoCount} | Two-Strike Breaker: ${summary.circuitBreakerCount} | RO Violations: ${summary.readonlyViolationCount} | Budget Exceeded: ${summary.budgetExceededCount}`
        );
        console.log(`Duration: p50=${summary.durationMs.p50}ms | p95=${summary.durationMs.p95}ms`);
        if (runsWithUsage > 0) {
            const cacheNote =
                exactUsageRuns > 0
                    ? ` | cacheRead=${totalCacheReadTokensSum} (exact=${exactUsageRuns}/${runsWithUsage})`
                    : '';
            console.log(
                `Usage: avg=${summary.tokenUsage.avgTokensPerRun} tok/run${cacheNote} | avgCost=$${summary.tokenUsage.avgEstimatedCostUsd.toFixed(4)} | totalCost=$${summary.tokenUsage.totalEstimatedCostUsd.toFixed(4)}`
            );
        }
        if (topBlockers.length > 0) {
            console.log('\nTop Reviewer Blockers:');
            for (const b of topBlockers.slice(0, 5)) {
                console.log(`  - (${b.count}x) ${b.reason}`);
            }
        }
        if (topGateFailures.length > 0) {
            console.log('\nTop Gate Failures:');
            for (const g of topGateFailures.slice(0, 5)) {
                console.log(`  - (${g.count}x) ${g.reason}`);
            }
        }
    }
}
