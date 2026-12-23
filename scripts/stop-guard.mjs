#!/usr/bin/env node
/**
 * AQA Harness Kit — Runtime Stop Guard (`core/stop-guard.mjs`).
 *
 * Runs `node scripts/audit-tests.mjs --changed` on turn completion (`Stop` hook).
 *  - If CRITICAL AST violations are found, returns `{ decision: "continue", reason: "..." }`
 *    to force the agent to fix them before delivering its final response.
 *  - Includes a retry circuit-breaker (`stopGuardMaxRetries`, default 2) to prevent infinite loops.
 *  - Fails open on timeout (>5s) or missing auditor script so it never wedges the session.
 */

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_MAX_RETRIES = 2;
const RETRY_TTL_MS = 5 * 60 * 1000;
const EDITED_MARKER_TTL_MS = 60 * 60 * 1000; // 1 hour

function normalizeRepoRoot(candidate) {
    const resolved = path.resolve(candidate);
    if (path.basename(resolved) === '.agents') {
        const parent = path.dirname(resolved);
        if (fs.existsSync(path.join(parent, 'package.json')) || fs.existsSync(path.join(parent, 'scripts'))) {
            return parent;
        }
    }
    return resolved;
}

function resolveRepoRoot(payload, options = {}) {
    if (options.repoRoot) return path.resolve(options.repoRoot);
    if (typeof payload?.cwd === 'string' && payload.cwd.trim()) return normalizeRepoRoot(payload.cwd.trim());
    if (
        Array.isArray(payload?.workspacePaths) &&
        typeof payload.workspacePaths[0] === 'string' &&
        payload.workspacePaths[0].trim()
    ) {
        return normalizeRepoRoot(payload.workspacePaths[0].trim());
    }
    return path.resolve(__dirname, '..');
}

function getEditedMarkerFile(repoRoot, sessionId) {
    const key = crypto
        .createHash('sha256')
        .update(`${path.resolve(repoRoot)}::${sessionId || 'default'}`)
        .digest('hex')
        .slice(0, 14);
    return path.join(os.tmpdir(), `appds-edited-${key}.json`);
}

function hasRecentEditedMarker(repoRoot, sessionId) {
    const markerFile = getEditedMarkerFile(repoRoot, sessionId);
    if (!fs.existsSync(markerFile)) return false;
    try {
        const data = JSON.parse(fs.readFileSync(markerFile, 'utf8'));
        return Date.now() - (Number(data.updatedAt) || 0) <= EDITED_MARKER_TTL_MS;
    } catch {
        return false;
    }
}

function clearEditedMarker(repoRoot, sessionId) {
    const markerFile = getEditedMarkerFile(repoRoot, sessionId);
    try {
        if (fs.existsSync(markerFile)) fs.unlinkSync(markerFile);
    } catch (err) {
        if (process.env.DEBUG_HOOKS) {
            process.stderr.write(`[stop-guard] Edited marker cleanup skipped (${String(err)})\n`);
        }
    }
}

function loadStopConfig(repoRoot) {
    const cfgPath = path.join(repoRoot, 'aqa-harness.config.json');
    let hooks = {};
    if (fs.existsSync(cfgPath)) {
        try {
            const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
            if (cfg && typeof cfg.hooks === 'object') hooks = cfg.hooks;
        } catch (err) {
            process.stderr.write(`[stop-guard] Invalid config (${String(err)})\n`);
        }
    }
    return {
        timeoutMs: Number(hooks.stopGuardTimeoutMs) || DEFAULT_TIMEOUT_MS,
        maxRetries: Number(hooks.stopGuardMaxRetries) || DEFAULT_MAX_RETRIES,
    };
}

function getRetryStateFile(repoRoot, sessionId) {
    const key = crypto
        .createHash('sha256')
        .update(`${repoRoot}::${sessionId || 'default'}`)
        .digest('hex')
        .slice(0, 12);
    return path.join(os.tmpdir(), `aqa-stop-guard-${key}.json`);
}

function readRetryCount(stateFile) {
    if (!fs.existsSync(stateFile)) return 0;
    try {
        const data = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
        if (Date.now() - (data.updatedAt || 0) > RETRY_TTL_MS) return 0;
        return Number(data.count) || 0;
    } catch {
        return 0;
    }
}

function writeRetryCount(stateFile, count) {
    try {
        fs.writeFileSync(stateFile, JSON.stringify({ count, updatedAt: Date.now() }), 'utf8');
    } catch (err) {
        process.stderr.write(`[stop-guard] Retry state write skipped (${String(err)})\n`);
    }
}

function clearRetryCount(stateFile) {
    try {
        if (fs.existsSync(stateFile)) fs.unlinkSync(stateFile);
    } catch (err) {
        process.stderr.write(`[stop-guard] Retry state cleanup skipped (${String(err)})\n`);
    }
}

export function evaluateStop(payload = {}, options = {}) {
    const repoRoot = resolveRepoRoot(payload, options);
    const cfg = loadStopConfig(repoRoot);
    const sessionId = String(payload?.conversationId || payload?.session_id || payload?.conversation_id || 'default');
    const stateFile = options.stateFile || getRetryStateFile(repoRoot, sessionId);
    const isContinuation = Boolean(payload?.continuationActive ?? payload?.stop_hook_active);

    // Only run AST audit on Stop when the current conversation actually edited .ts/.mjs files
    const requireEditedMarker = options.requireEditedMarker ?? true;
    if (requireEditedMarker && !hasRecentEditedMarker(repoRoot, sessionId)) {
        return { decision: 'allow' };
    }

    const retries = readRetryCount(stateFile);
    if (isContinuation && retries >= cfg.maxRetries) {
        clearRetryCount(stateFile);
        clearEditedMarker(repoRoot, sessionId);
        return {
            decision: 'allow',
            warning: `Stop guard reached max retries (${cfg.maxRetries}); allowing turn completion to prevent infinite loop.`,
        };
    }

    const candidates = [
        path.join(repoRoot, 'scripts', 'audit-tests.mjs'),
        path.join(repoRoot, 'core', 'audit-tests.mjs'),
    ];
    const auditorPath = options.auditorPath || candidates.find((p) => fs.existsSync(p));
    if (!auditorPath) {
        return { decision: 'allow' };
    }

    const res = spawnSync('node', [auditorPath, '--changed'], {
        cwd: repoRoot,
        encoding: 'utf8',
        timeout: cfg.timeoutMs,
    });

    if (res.error && res.error.code === 'ETIMEDOUT') {
        return {
            decision: 'allow',
            warning: `Stop guard timed out after ${cfg.timeoutMs}ms (fail-open).`,
        };
    }

    if (res.status === 0) {
        clearRetryCount(stateFile);
        clearEditedMarker(repoRoot, sessionId);
        return { decision: 'allow' };
    }

    const output = ((res.stderr || '') + '\n' + (res.stdout || '')).trim();
    // If typescript isn't installed in a non-TS repo, fail-open instead of blocking every turn
    if (/ERR_MODULE_NOT_FOUND.*typescript/i.test(output)) {
        return { decision: 'allow', warning: 'TypeScript not installed; skipping AST stop guard.' };
    }

    if (retries >= cfg.maxRetries) {
        clearRetryCount(stateFile);
        clearEditedMarker(repoRoot, sessionId);
        return {
            decision: 'allow',
            warning: `Stop guard reached max retries (${cfg.maxRetries}) with remaining violations.`,
        };
    }

    writeRetryCount(stateFile, retries + 1);
    return {
        decision: 'continue',
        reason: `CRITICAL AST guardrail violations detected in changed files (attempt ${retries + 1}/${cfg.maxRetries}). Fix them before finishing:\n${output.slice(-2000)}`,
    };
}

function main() {
    let payload = {};
    try {
        const raw = fs.readFileSync(0, 'utf8');
        if (raw.trim()) payload = JSON.parse(raw);
    } catch (err) {
        if (process.env.DEBUG_HOOKS) {
            process.stderr.write(`[stop-guard] Non-JSON stdin (${String(err)})\n`);
        }
    }

    const result = evaluateStop(payload);
    if (result.warning) {
        process.stderr.write(`[stop-guard] ${result.warning}\n`);
    }
    // Antigravity Stop protojson contract: strictly `decision` (+ optional `reason`), never unknown keys.
    const protoOutput =
        result.decision === 'continue'
            ? { decision: 'continue', reason: result.reason || 'Fix AST guardrail violations before finishing.' }
            : { decision: 'allow' };
    process.stdout.write(`${JSON.stringify(protoOutput)}\n`);
    process.exitCode = 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    main();
}
