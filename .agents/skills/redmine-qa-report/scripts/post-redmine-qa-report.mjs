#!/usr/bin/env node
/**
 * Redmine QA Report Poster & Inspector for APPDS.
 *
 * Usage:
 *   node .agents/skills/redmine-qa-report/scripts/post-redmine-qa-report.mjs --inspect <issue-id>
 *   node .agents/skills/redmine-qa-report/scripts/post-redmine-qa-report.mjs --post <issue-id> \
 *     --notes-file <path> [--status-id <id>] [--assign-pm | --assigned-to-id <id>] \
 *     [--attach <path> ...] [--dry-run]
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

const DEFAULT_REDMINE_URL = 'https://redmine.eco-n-tech.co.uk';
const PM_USER_ID = 87; // Katerina Igolkina (PM)
const PM_USER_NAME = 'Katerina Igolkina';
const QA_ACTIVITY_ID = 13; // QA time_entry activity
const QA_ACTIVITY_NAME = 'QA';

const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm']);
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

const MIME_BY_EXT = {
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.webm': 'video/webm',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
};

function parseEnvFile(filePath) {
    if (!fs.existsSync(filePath)) return {};
    const out = {};
    for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eq = line.indexOf('=');
        if (eq <= 0) continue;
        const key = line.slice(0, eq).trim();
        let val = line.slice(eq + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
            val = val.slice(1, -1);
        }
        out[key] = val;
    }
    return out;
}

function loadRedmineConfig() {
    const merged = {
        ...parseEnvFile(path.join(os.homedir(), '.config', 'redmine', '.env')),
        ...parseEnvFile(path.join(process.cwd(), '.env')),
        ...process.env,
    };
    const baseUrl = (merged.REDMINE_URL || DEFAULT_REDMINE_URL).replace(/\/+$/, '');
    const apiKey = merged.REDMINE_API_KEY;
    if (!apiKey) {
        throw new Error('Missing REDMINE_API_KEY (checked process.env, ./.env, ~/.config/redmine/.env).');
    }
    return { baseUrl, apiKey };
}

function normalizeIssueId(raw) {
    const match = String(raw || '').match(/(\d+)/);
    if (!match) throw new Error(`Invalid Redmine issue ID/URL: "${raw}"`);
    return match[1];
}

function discoverTaskMedia(issueId) {
    const dir = path.resolve(process.cwd(), 'TaskVideo', issueId);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
        return { dir, videos: [], screenshots: [], recommended: [] };
    }
    const entries = fs
        .readdirSync(dir)
        .filter((f) => !f.startsWith('.'))
        .map((f) => path.join(dir, f))
        .filter((full) => fs.statSync(full).isFile())
        .sort();

    const videos = entries.filter((f) => VIDEO_EXTS.has(path.extname(f).toLowerCase()));
    const screenshots = entries.filter((f) => IMAGE_EXTS.has(path.extname(f).toLowerCase()));

    // Prefer .mp4 videos if present; fallback to other videos; fallback to screenshots only if no video exists.
    const mp4Videos = videos.filter((f) => path.extname(f).toLowerCase() === '.mp4');
    const recommended = mp4Videos.length > 0 ? mp4Videos : videos.length > 0 ? videos : screenshots;
    return { dir, videos, screenshots, recommended };
}

function parseArgs(argv) {
    const opts = {
        mode: null,
        issueId: null,
        notesFile: null,
        notes: null,
        statusId: null,
        assignedToId: null,
        assignPm: false,
        hours: null,
        activityId: QA_ACTIVITY_ID,
        timeComments: '',
        attachments: [],
        dryRun: false,
    };

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--inspect') {
            opts.mode = 'inspect';
            opts.issueId = normalizeIssueId(argv[++i]);
        } else if (arg === '--post') {
            opts.mode = 'post';
            opts.issueId = normalizeIssueId(argv[++i]);
        } else if (arg === '--log-time') {
            opts.mode = 'log-time';
            opts.issueId = normalizeIssueId(argv[++i]);
        } else if (arg === '--notes-file') {
            opts.notesFile = argv[++i];
        } else if (arg === '--notes') {
            opts.notes = argv[++i];
        } else if (arg === '--status-id') {
            opts.statusId = Number(argv[++i]);
        } else if (arg === '--assigned-to-id') {
            opts.assignedToId = Number(argv[++i]);
        } else if (arg === '--assign-pm') {
            opts.assignPm = true;
        } else if (arg === '--hours') {
            opts.hours = Number(argv[++i]);
        } else if (arg === '--activity-id') {
            opts.activityId = Number(argv[++i]);
        } else if (arg === '--time-comments') {
            opts.timeComments = argv[++i] ?? '';
        } else if (arg === '--attach') {
            opts.attachments.push(argv[++i]);
        } else if (arg === '--dry-run') {
            opts.dryRun = true;
        } else {
            throw new Error(`Unknown CLI flag: "${arg}"`);
        }
    }

    if (!opts.mode || !opts.issueId) {
        throw new Error('Specify --inspect <issue-id>, --post <issue-id>, or --log-time <issue-id>.');
    }
    return opts;
}

async function runInspect(issueId, config) {
    const res = await fetch(`${config.baseUrl}/issues/${issueId}.json?include=allowed_statuses`, {
        headers: { 'X-Redmine-API-Key': config.apiKey },
        signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
        throw new Error(`GET /issues/${issueId}.json failed (${res.status})`);
    }
    const { issue } = await res.json();
    const media = discoverTaskMedia(issueId);

    console.log(
        JSON.stringify(
            {
                issue_id: issue.id,
                url: `${config.baseUrl}/issues/${issue.id}`,
                subject: issue.subject,
                current_status: issue.status,
                assigned_to: issue.assigned_to || null,
                author: issue.author || null,
                allowed_statuses: issue.allowed_statuses || [],
                spent_hours: issue.spent_hours ?? 0,
                pm_default: { id: PM_USER_ID, name: PM_USER_NAME },
                qa_activity: { id: QA_ACTIVITY_ID, name: QA_ACTIVITY_NAME },
                media,
            },
            null,
            2
        )
    );
}

async function uploadAttachment(filePath, config) {
    const absPath = path.resolve(filePath);
    if (!fs.existsSync(absPath)) {
        throw new Error(`Attachment not found: ${absPath}`);
    }
    const filename = path.basename(absPath);
    const ext = path.extname(filename).toLowerCase();
    const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';
    const bytes = fs.readFileSync(absPath);

    const res = await fetch(`${config.baseUrl}/uploads.json?filename=${encodeURIComponent(filename)}`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/octet-stream',
            'X-Redmine-API-Key': config.apiKey,
        },
        body: bytes,
        signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) {
        throw new Error(`Upload failed (${res.status}) for ${filename}`);
    }
    const data = await res.json();
    if (!data?.upload?.token) {
        throw new Error(`Upload succeeded for ${filename} but token missing`);
    }
    return {
        token: data.upload.token,
        filename,
        content_type: contentType,
        id: data.upload.id ?? null,
    };
}

async function logTimeEntry(issueId, hours, activityId, comments, config, dryRun) {
    if (!Number.isFinite(hours) || hours <= 0) {
        throw new Error(`Invalid --hours value: "${hours}". Must be a positive number (e.g. 0.5, 1, 1.5).`);
    }
    const resolvedComments = typeof comments === 'string' && comments.trim() ? comments.trim() : 'QA testing';
    const timeEntryPayload = {
        issue_id: Number(issueId),
        hours,
        activity_id: Number.isInteger(activityId) && activityId > 0 ? activityId : QA_ACTIVITY_ID,
        comments: resolvedComments,
    };
    if (dryRun) {
        return { dryRun: true, url: `${config.baseUrl}/time_entries.json`, time_entry: timeEntryPayload };
    }
    const res = await fetch(`${config.baseUrl}/time_entries.json`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-Redmine-API-Key': config.apiKey,
        },
        body: JSON.stringify({ time_entry: timeEntryPayload }),
        signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
        const err = await res.text();
        throw new Error(`POST /time_entries.json failed (${res.status}): ${err.slice(0, 300)}`);
    }
    const data = await res.json();
    return {
        id: data?.time_entry?.id ?? null,
        hours: data?.time_entry?.hours ?? hours,
        activity_id: timeEntryPayload.activity_id,
    };
}

async function runPost(opts, config) {
    let notes = opts.notes ?? '';
    if (opts.notesFile) {
        notes = fs.readFileSync(path.resolve(opts.notesFile), 'utf8').trim();
    }
    if (!notes) {
        throw new Error('Missing comment text: provide --notes or --notes-file.');
    }

    const assignedToId = opts.assignPm ? PM_USER_ID : opts.assignedToId;
    const issuePayload = { notes };
    if (Number.isInteger(opts.statusId) && opts.statusId > 0) {
        issuePayload.status_id = opts.statusId;
    }
    if (Number.isInteger(assignedToId) && assignedToId > 0) {
        issuePayload.assigned_to_id = assignedToId;
    }

    if (opts.dryRun) {
        const timeDryRun =
            opts.hours !== null
                ? await logTimeEntry(opts.issueId, opts.hours, opts.activityId, opts.timeComments, config, true)
                : null;
        console.log(
            JSON.stringify(
                {
                    dryRun: true,
                    url: `${config.baseUrl}/issues/${opts.issueId}.json`,
                    issue: issuePayload,
                    attachments: opts.attachments.map((a) => path.resolve(a)),
                    time_entry: timeDryRun,
                },
                null,
                2
            )
        );
        return;
    }

    const uploads = [];
    for (const filePath of opts.attachments) {
        const uploaded = await uploadAttachment(filePath, config);
        uploads.push({
            token: uploaded.token,
            filename: uploaded.filename,
            content_type: uploaded.content_type,
        });
    }
    if (uploads.length > 0) {
        issuePayload.uploads = uploads;
    }

    const res = await fetch(`${config.baseUrl}/issues/${opts.issueId}.json`, {
        method: 'PUT',
        headers: {
            'Content-Type': 'application/json',
            'X-Redmine-API-Key': config.apiKey,
        },
        body: JSON.stringify({ issue: issuePayload }),
        signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
        const err = await res.text();
        throw new Error(`PUT /issues/${opts.issueId}.json failed (${res.status}): ${err.slice(0, 300)}`);
    }

    const loggedTime =
        opts.hours !== null
            ? await logTimeEntry(opts.issueId, opts.hours, opts.activityId, opts.timeComments, config, false)
            : null;

    console.log(
        JSON.stringify(
            {
                ok: true,
                status: res.status,
                url: `${config.baseUrl}/issues/${opts.issueId}`,
                status_id: issuePayload.status_id ?? null,
                assigned_to_id: issuePayload.assigned_to_id ?? null,
                attached: uploads.map((u) => u.filename),
                time_entry: loggedTime,
            },
            null,
            2
        )
    );
}

const opts = parseArgs(process.argv.slice(2));
const config = loadRedmineConfig();

if (opts.mode === 'inspect') {
    await runInspect(opts.issueId, config);
} else if (opts.mode === 'log-time') {
    const result = await logTimeEntry(
        opts.issueId,
        opts.hours,
        opts.activityId,
        opts.timeComments,
        config,
        opts.dryRun
    );
    console.log(JSON.stringify({ ok: true, issue_id: Number(opts.issueId), time_entry: result }, null, 2));
} else {
    await runPost(opts, config);
}
