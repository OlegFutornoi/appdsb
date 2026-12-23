#!/usr/bin/env node
/**
 * APPDS Closed-Loop Memory Synthesizer (`npm run memory:brief`).
 *
 * Closes the feedback loop between historical orchestrator runs (`logs/orchestrator-runs.jsonl`)
 * and flake history (`logs/flake-history.json`), persisting `logs/orchestrator-memory.json`
 * and emitting a compact, token-efficient prompt brief for Phase 0 Grounding & Phase 1 Author.
 *
 * Usage:
 *   node scripts/orchestrator-memory.mjs [--brief] [--json] [--ledger=...] [--flakes=...] [--out=...]
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const repoRoot = process.cwd();
const argv = process.argv.slice(2);

const DEFAULT_FLAKE_PATH = path.join(repoRoot, 'logs/flake-history.json');
const REGISTRY_PATH = path.join(repoRoot, 'docs/test-registry.json');
const TTL_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_ANALYZED_RUNS = 30;

const BLOCKER_CODE_GUIDANCE = {
    UNTESTED_AC: 'Cover 100% of Acceptance Criteria and plan requirements (verify-plan / AP-001).',
    WEAK_ASSERTION: 'Pin exact HTTP statuses/counts and non-vacuous assertions (AP-001, AP-002, AP-012).',
    LOCATOR_VIOLATION:
        'Keep all selectors in Page/Screen Objects; zero XPath or raw locators in specs (AP-003, AP-005).',
    FLAKY_TIMING: 'Use pollUntil() / web-first assertions; zero waitForTimeout/pause or timing races (AP-004, AP-007).',
    CONTRACT_SECURITY:
        'Enforce strict non-empty Zod schemas, assertNoServerInfoLeak, and @prod_safe boundaries (AP-010, AP-013).',
    DOC_DRIFT: 'Keep feature README.md and active plan synced with actual spec tags and assertions.',
    SCOPE_CREEP: 'Stay strictly within claimed paths and active plan scope.',
};

let ledgerPath = path.join(repoRoot, 'logs/orchestrator-runs.jsonl');
let flakePath = DEFAULT_FLAKE_PATH;
let outPath = path.join(repoRoot, 'logs/orchestrator-memory.json');
let explicitOut = false;
let layerFilter = '';
let mode = 'sync';

for (const arg of argv) {
    if (arg === '--brief') {
        mode = 'brief';
    } else if (arg === '--json') {
        mode = 'json';
    } else if (arg === '--help' || arg === '-h') {
        console.log(
            'Usage: node scripts/orchestrator-memory.mjs [--brief|--json] [--layer=api|web|mobile|e2e] [--ledger=...] [--flakes=...] [--out=...]'
        );
        process.exit(0);
    } else if (arg.startsWith('--layer=')) {
        layerFilter = arg.slice('--layer='.length).trim().toLowerCase();
    } else if (arg.startsWith('--ledger=')) {
        ledgerPath = path.resolve(repoRoot, arg.slice('--ledger='.length));
    } else if (arg.startsWith('--flakes=')) {
        flakePath = path.resolve(repoRoot, arg.slice('--flakes='.length));
    } else if (arg.startsWith('--out=')) {
        outPath = path.resolve(repoRoot, arg.slice('--out='.length));
        explicitOut = true;
    } else {
        console.error(`[orchestrator-memory] Unknown argument "${arg}".`);
        process.exit(1);
    }
}

function getModifiedRepoFiles() {
    try {
        const out = execFileSync('git', ['status', '--porcelain=v1'], {
            cwd: repoRoot,
            encoding: 'utf8',
            timeout: 5000,
        });
        const files = new Set();
        for (const line of out.split(/\r?\n/)) {
            if (!line.trim()) continue;
            let f = line.slice(3).trim();
            if (f.includes(' -> ')) f = f.split(' -> ')[1].trim();
            if (f.startsWith('"') && f.endsWith('"')) f = f.slice(1, -1);
            files.add(f);
        }
        return files;
    } catch {
        return new Set();
    }
}

function loadRegisteredTestIds() {
    if (!fs.existsSync(REGISTRY_PATH)) return null;
    try {
        const raw = JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'));
        const ids = new Set();
        const items = Array.isArray(raw) ? raw : Array.isArray(raw?.tests) ? raw.tests : [];
        for (const t of items) {
            if (t?.id) ids.add(String(t.id));
        }
        return ids.size > 0 ? ids : null;
    } catch {
        return null;
    }
}

function isWithinTtl(tsRaw, nowMs) {
    if (!tsRaw) return true; // Keep synthetic test entries that omit timestamp
    const parsed = Date.parse(String(tsRaw));
    if (Number.isNaN(parsed)) return true;
    return nowMs - parsed <= TTL_MS;
}

function matchesLayer(run, layer) {
    if (!layer) return true;
    const author = String(run?.author || '').toLowerCase();
    if (!author || author === 'self') return true;
    if (layer === 'api') return author.includes('api');
    if (layer === 'web') return author.includes('web');
    if (layer === 'mobile') return author.includes('mobile');
    return true;
}

function readJsonl(filePath) {
    if (!fs.existsSync(filePath)) return [];
    return fs
        .readFileSync(filePath, 'utf8')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => {
            try {
                return JSON.parse(l);
            } catch {
                return null;
            }
        })
        .filter(Boolean);
}

function extractFlakyTests(filePath, nowMs) {
    if (!fs.existsSync(filePath)) return [];
    const useRegistryFilter = path.resolve(filePath) === path.resolve(DEFAULT_FLAKE_PATH);
    const registeredIds = useRegistryFilter ? loadRegisteredTestIds() : null;
    try {
        const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        const tests = data && typeof data.tests === 'object' ? data.tests : {};
        const flagged = [];
        for (const [id, entry] of Object.entries(tests)) {
            if (registeredIds && !registeredIds.has(id)) continue;
            const allRuns = Array.isArray(entry?.runs) ? entry.runs : [];
            const recentRuns = allRuns.filter((r) => isWithinTtl(r?.ts, nowMs));
            if (recentRuns.length < 2) continue;
            const lastSeen = recentRuns[recentRuns.length - 1]?.ts || null;
            if (!isWithinTtl(lastSeen, nowMs)) continue;
            const badCount = recentRuns.filter((h) => h.outcome === 'flaky' || h.outcome === 'failed').length;
            const flakeRate = Number(((badCount / recentRuns.length) * 100).toFixed(1));
            if (flakeRate >= 20) {
                flagged.push({
                    id,
                    flakeRatePct: flakeRate,
                    runs: recentRuns.length,
                    quarantined: recentRuns.length >= 3 && flakeRate >= 40,
                    lastSeen,
                });
            }
        }
        return flagged.sort((a, b) => b.flakeRatePct - a.flakeRatePct).slice(0, 10);
    } catch {
        return [];
    }
}

const nowMs = Date.now();
const modifiedRepoFiles = getModifiedRepoFiles();
const runs = readJsonl(ledgerPath)
    .filter((r) => isWithinTtl(r?.timestamp, nowMs) && matchesLayer(r, layerFilter))
    .slice(-MAX_ANALYZED_RUNS);
const blockerByCode = new Map();
const gateFreq = new Map();

function parseBlocker(raw) {
    if (raw && typeof raw === 'object') {
        const code =
            String(raw.code || 'OTHER')
                .trim()
                .toUpperCase() || 'OTHER';
        const file = String(raw.file || '(general)').trim() || '(general)';
        const reason = String(raw.reason || '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 140);
        return { code, file, reason, label: `${file}: ${reason || '(no reason)'}` };
    }
    const text = String(raw || '')
        .replace(/\s+/g, ' ')
        .trim();
    const m = text.match(/^\[([A-Z_]+)\]\s*(.*)$/);
    if (m) {
        return { code: m[1], file: '(general)', reason: m[2].slice(0, 140), label: m[2].slice(0, 140) };
    }
    return { code: 'OTHER', file: '(general)', reason: text.slice(0, 140), label: text.slice(0, 140) };
}

for (const run of runs) {
    for (const b of Array.isArray(run.reviewer_blockers) ? run.reviewer_blockers : []) {
        const parsed = parseBlocker(b);
        if (!parsed.label) continue;
        const entry = blockerByCode.get(parsed.code) || {
            code: parsed.code,
            count: 0,
            examples: [],
            activeExamples: [],
        };
        entry.count += 1;
        if (entry.examples.length < 2 && !entry.examples.includes(parsed.label)) {
            entry.examples.push(parsed.label);
        }
        const isFileSpecific = parsed.file !== '(general)' && /\.(?:ts|mjs|js|py|md)\b/.test(parsed.file);
        if (!isFileSpecific || modifiedRepoFiles.has(parsed.file)) {
            if (entry.activeExamples.length < 2 && !entry.activeExamples.includes(parsed.label)) {
                entry.activeExamples.push(parsed.label);
            }
        }
        blockerByCode.set(parsed.code, entry);
    }
    for (const g of Array.isArray(run.gate_failures) ? run.gate_failures : []) {
        const clean = String(g).replace(/\s+/g, ' ').trim().slice(0, 140);
        if (clean) gateFreq.set(clean, (gateFreq.get(clean) || 0) + 1);
    }
}

const recurringBlockers = [...blockerByCode.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)
    .map(({ code, count, examples, activeExamples }) => {
        const generalized = BLOCKER_CODE_GUIDANCE[code]
            ? `[${code}] ${BLOCKER_CODE_GUIDANCE[code]}`
            : `[${code}] ${activeExamples[0] || examples[0] || ''}`.trim();
        const pattern = activeExamples.length > 0 && code === 'OTHER' ? `[${code}] ${activeExamples[0]}` : generalized;
        return {
            code,
            count,
            pattern,
            examples: activeExamples.length > 0 ? activeExamples : examples,
        };
    });

const recurringGateFailures = [...gateFreq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([pattern, count]) => ({ pattern, count }));

const flakyTests = extractFlakyTests(flakePath, nowMs);

const memory = {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    analyzedRuns: runs.length,
    recurringBlockers,
    recurringGateFailures,
    flakyTests,
};

// Avoid overwriting the global memory file during layer-scoped read-only queries (`--brief`/`--json`)
if (mode === 'sync' || explicitOut || !layerFilter) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(memory, null, 2) + '\n', 'utf8');
}

if (mode === 'json') {
    console.log(JSON.stringify(memory, null, 2));
} else if (mode === 'brief') {
    const lines = ['=== CLOSED-LOOP MEMORY & FLAKE QUARANTINE BRIEF ==='];
    if (recurringBlockers.length === 0 && recurringGateFailures.length === 0 && flakyTests.length === 0) {
        lines.push('- No recurring orchestrator blockers or active flaky quarantines recorded yet.');
    } else {
        if (recurringBlockers.length > 0) {
            lines.push('Recurring Reviewer Blockers (PROACTIVELY PREVENT):');
            for (const b of recurringBlockers) lines.push(`  - (${b.count}x) ${b.pattern}`);
        }
        if (recurringGateFailures.length > 0) {
            lines.push('Recurring Code Gate Failures:');
            for (const g of recurringGateFailures) lines.push(`  - (${g.count}x) ${g.pattern}`);
        }
        if (flakyTests.length > 0) {
            lines.push('Active Flaky / Quarantined Tests:');
            for (const f of flakyTests) {
                const badge = f.quarantined ? 'QUARANTINE' : 'WATCH';
                lines.push(`  - [${badge}] ${f.id} (${f.flakeRatePct}% non-pass over ${f.runs} runs)`);
            }
        }
    }
    console.log(lines.join('\n'));
} else {
    console.log(
        `[orchestrator-memory] Synced ${path.relative(repoRoot, outPath)} (runs=${runs.length}, blockers=${recurringBlockers.length}, flaky=${flakyTests.length}).`
    );
}
