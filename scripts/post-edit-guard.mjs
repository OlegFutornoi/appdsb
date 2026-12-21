#!/usr/bin/env node
/**
 * APPDS Runtime PostToolUse Guard (`scripts/post-edit-guard.mjs`).
 *
 * Gives the authoring agent IMMEDIATE feedback after every file write/edit instead of at the end of the turn:
 *  - Runs the AST auditor (`scripts/audit-tests.mjs <file>`) on the edited `.ts`/`.mjs` file.
 *  - Runs ESLint on that single file when it lives inside the repo.
 *  - On violations returns `{ decision: "block", reason }` and exits `2` (stderr carries the reason) so the agent fixes it now.
 *  - Per-file retry circuit-breaker (`MAX_RETRIES`) prevents infinite loops; fails open on timeout/missing tooling.
 *
 * Model-independent by design: the harness, not the prompt, enforces quality.
 */

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

const MAX_RETRIES = 3;
const RETRY_TTL_MS = 10 * 60 * 1000;
const TOOL_TIMEOUT_MS = 25_000;
const EDIT_TOOL_RE = /(write|edit|replace|create|patch|multi_?edit)/i;
const SKIP_PATH_RE = /(^|\/)(node_modules|dist|\.agents|\.agent|\.husky|dumps|logs|allure-results|test-results)(\/|$)/;

function extractToolName(payload) {
    return String(payload?.tool_name || payload?.toolName || payload?.name || '');
}

function extractFilePath(payload) {
    const raw = payload?.tool_input ?? payload?.toolInput ?? payload?.input ?? payload?.arguments ?? {};
    const input = typeof raw === 'string' ? safeJson(raw) : raw;
    return String(
        input?.Path || input?.path || input?.file_path || input?.TargetFile || input?.AbsolutePath || ''
    ).trim();
}

function safeJson(text) {
    try {
        return JSON.parse(text);
    } catch {
        return {};
    }
}

function stateFileFor(repoRoot, sessionId, relFile) {
    const key = crypto.createHash('sha256').update(`${repoRoot}::${sessionId}::${relFile}`).digest('hex').slice(0, 14);
    return path.join(os.tmpdir(), `appds-post-edit-${key}.json`);
}

function readCount(file) {
    try {
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (Date.now() - (data.updatedAt || 0) > RETRY_TTL_MS) return 0;
        return Number(data.count) || 0;
    } catch {
        return 0;
    }
}

function writeCount(file, count) {
    try {
        fs.writeFileSync(file, JSON.stringify({ count, updatedAt: Date.now() }), 'utf8');
    } catch (err) {
        if (process.env.DEBUG_HOOKS) process.stderr.write(`[post-edit-guard] writeCount failed: ${String(err)}\n`);
    }
}

function clearCount(file) {
    try {
        fs.rmSync(file, { force: true });
    } catch (err) {
        if (process.env.DEBUG_HOOKS) process.stderr.write(`[post-edit-guard] clearCount failed: ${String(err)}\n`);
    }
}

export function evaluateEdit(payload = {}, options = {}) {
    const repoRoot = options.repoRoot || process.cwd();
    const toolName = extractToolName(payload);
    if (toolName && !EDIT_TOOL_RE.test(toolName)) return { decision: 'allow' };

    const filePath = extractFilePath(payload);
    if (!filePath || !/\.(ts|mjs)$/.test(filePath)) return { decision: 'allow' };

    const fullPath = path.isAbsolute(filePath) ? filePath : path.resolve(repoRoot, filePath);
    if (!fs.existsSync(fullPath)) return { decision: 'allow' };

    const relFile = path.relative(repoRoot, fullPath).split(path.sep).join('/');
    const insideRepo = !relFile.startsWith('..');
    if (insideRepo && SKIP_PATH_RE.test(relFile)) return { decision: 'allow' };

    const auditor = options.auditorPath || path.join(repoRoot, 'scripts', 'audit-tests.mjs');
    if (!fs.existsSync(auditor)) return { decision: 'allow' };

    const sessionId = String(payload?.session_id || payload?.conversation_id || 'default');
    const stateFile = options.stateFile || stateFileFor(repoRoot, sessionId, relFile);
    const retries = readCount(stateFile);

    const findings = [];
    const audit = spawnSync('node', [auditor, fullPath], { cwd: repoRoot, encoding: 'utf8', timeout: TOOL_TIMEOUT_MS });
    if (audit.error?.code === 'ETIMEDOUT') {
        return { decision: 'allow', warning: 'post-edit-guard audit timed out (fail-open).' };
    }
    if (audit.status !== 0) {
        findings.push(`AST audit (${relFile}):\n${`${audit.stdout || ''}\n${audit.stderr || ''}`.trim().slice(-1500)}`);
    }

    if (insideRepo && !options.skipEslint) {
        const lint = spawnSync('npx', ['--no-install', 'eslint', '--max-warnings=0', fullPath], {
            cwd: repoRoot,
            encoding: 'utf8',
            timeout: TOOL_TIMEOUT_MS,
        });
        if (lint.error?.code === 'ETIMEDOUT') {
            return { decision: 'allow', warning: 'post-edit-guard eslint timed out (fail-open).' };
        }
        if (lint.status !== 0 && lint.status !== null) {
            findings.push(`ESLint (${relFile}):\n${`${lint.stdout || ''}\n${lint.stderr || ''}`.trim().slice(-1500)}`);
        }
    }

    if (findings.length === 0) {
        clearCount(stateFile);
        return { decision: 'allow' };
    }

    if (retries >= MAX_RETRIES) {
        clearCount(stateFile);
        return {
            decision: 'allow',
            warning: `post-edit-guard reached ${MAX_RETRIES} retries for ${relFile}; findings remain — stop-guard/verify will still block.`,
        };
    }

    writeCount(stateFile, retries + 1);
    return {
        decision: 'block',
        reason: `Fix these NOW before continuing (attempt ${retries + 1}/${MAX_RETRIES}):\n${findings.join('\n\n')}`,
    };
}

function main() {
    let payload = {};
    try {
        const raw = fs.readFileSync(0, 'utf8');
        if (raw.trim()) payload = JSON.parse(raw);
    } catch (err) {
        if (process.env.DEBUG_HOOKS) process.stderr.write(`[post-edit-guard] non-JSON stdin: ${String(err)}\n`);
    }
    const result = evaluateEdit(payload);
    process.stdout.write(`${JSON.stringify(result)}\n`);
    if (result.decision === 'block') {
        process.stderr.write(`${result.reason}\n`);
        process.exit(2);
    }
    process.exit(0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    main();
}
