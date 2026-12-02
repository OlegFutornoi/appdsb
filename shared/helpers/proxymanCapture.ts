import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { maskSensitive, sanitizeUrlForLog } from '@shared/api/httpClient.js';
import {
    analyticsEventSchema,
    analyticsSessionEventsResponseSchema,
    productEventsRequestSchema,
    productEventsResponseSchema,
    type AnalyticsEvent,
    type AnalyticsSessionEventsResponse,
    type ProductEventItem,
    type ProductEventsResponse,
} from '@shared/api/ds/schemas/analytics.schema.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';

const PROXYMAN_CLI = '/Applications/Proxyman.app/Contents/MacOS/proxyman-cli';

export interface CapturedAnalyticsRequest {
    startedAt: string;
    url: string;
    status: number;
    headers: Record<string, string>;
    events: AnalyticsEvent[];
    response: AnalyticsSessionEventsResponse;
}

export interface CapturedProductEventsRequest {
    startedAt: string;
    url: string;
    status: number;
    headers: Record<string, string>;
    events: ProductEventItem[];
    response: ProductEventsResponse;
}

export interface CapturedAppsFlyerEvent {
    startedAt: string;
    url: string;
    status: number;
    eventName: string | null;
}

interface HarHeader {
    name: string;
    value: string;
}

interface HarEntry {
    startedDateTime?: string;
    request: {
        method: string;
        url: string;
        headers: HarHeader[];
        postData?: { text?: string };
    };
    response: {
        status: number;
        content?: { text?: string; encoding?: string };
    };
}

export function ensureProxymanRunning(): { ip: string; port: number } {
    if (!fs.existsSync(PROXYMAN_CLI)) {
        throw new Error(`Proxyman CLI not found at ${PROXYMAN_CLI}. Install Proxyman before running E2E analytics.`);
    }
    try {
        const out = execFileSync(PROXYMAN_CLI, ['proxy-host'], { encoding: 'utf8', timeout: 10_000 });
        return JSON.parse(out) as { ip: string; port: number };
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(
            `Proxyman is not running or unreachable (${message}). Open Proxyman and configure iPhone Wi-Fi proxy.`,
            { cause: error }
        );
    }
}

export function clearProxymanSession(): void {
    execFileSync(PROXYMAN_CLI, ['clear-session'], { encoding: 'utf8', timeout: 10_000 });
}

export function captureAnalyticsRequestsFromProxyman(domain: string): CapturedAnalyticsRequest[] {
    const outPath = path.join(os.tmpdir(), `appds-proxyman-${process.pid}-${Date.now()}.har`);
    try {
        try {
            execFileSync(
                PROXYMAN_CLI,
                ['export-log', '--mode', 'domains', '--domains', domain, '--format', 'har', '--output', outPath],
                { encoding: 'utf8', timeout: 15_000, stdio: 'pipe' }
            );
        } catch {
            // Proxyman exits non-zero when zero flows matched the domain yet; return empty for pollUntil
            return [];
        }

        if (!fs.existsSync(outPath)) {
            return [];
        }
        const rawHar = JSON.parse(fs.readFileSync(outPath, 'utf8')) as { log?: { entries?: HarEntry[] } };
        const entries = rawHar.log?.entries ?? [];
        const sessionHits = entries.filter(
            (e) =>
                e.request.method === 'POST' &&
                e.request.url.includes('/analytics/sessions/events') &&
                e.response.status > 0
        );

        return sessionHits.map((entry) => {
            const rawHeaders: Record<string, string> = {};
            for (const h of entry.request.headers) {
                rawHeaders[h.name.toLowerCase()] = h.value;
            }
            const maskedHeaders = maskSensitive(rawHeaders) as Record<string, string>;

            const rawBody = JSON.parse(entry.request.postData?.text || '{}') as { events?: unknown[] };
            const events = (rawBody.events ?? []).map((ev, idx) =>
                assertSchema(analyticsEventSchema, ev, `Proxyman HAR event[${idx}]`)
            );

            const resText =
                entry.response.content?.encoding === 'base64'
                    ? Buffer.from(entry.response.content.text || '', 'base64').toString('utf8')
                    : entry.response.content?.text || '{}';
            const parsedRes = assertSchema(
                analyticsSessionEventsResponseSchema,
                JSON.parse(resText),
                'Proxyman HAR /analytics/sessions/events/ response'
            );

            return {
                startedAt: entry.startedDateTime || '',
                url: sanitizeUrlForLog(entry.request.url),
                status: entry.response.status,
                headers: maskedHeaders,
                events,
                response: parsedRes,
            };
        });
    } finally {
        if (fs.existsSync(outPath)) {
            fs.unlinkSync(outPath);
        }
    }
}

/**
 * Captures and strictly validates `POST /v1/analytics/events/` product-event batches from Proxyman HAR.
 */
export function captureProductEventsFromProxyman(domain: string): CapturedProductEventsRequest[] {
    const outPath = path.join(os.tmpdir(), `appds-proxyman-pe-${process.pid}-${Date.now()}.har`);
    try {
        try {
            execFileSync(
                PROXYMAN_CLI,
                ['export-log', '--mode', 'domains', '--domains', domain, '--format', 'har', '--output', outPath],
                { encoding: 'utf8', timeout: 15_000, stdio: 'pipe' }
            );
        } catch {
            return [];
        }

        if (!fs.existsSync(outPath)) {
            return [];
        }

        const rawHar = JSON.parse(fs.readFileSync(outPath, 'utf8')) as { log?: { entries?: HarEntry[] } };
        const entries = rawHar.log?.entries ?? [];
        const hits = entries.filter(
            (e) =>
                e.request.method === 'POST' &&
                e.request.url.includes('/analytics/events') &&
                !e.request.url.includes('/analytics/sessions/events') &&
                e.response.status > 0
        );

        return hits.map((entry) => {
            const rawHeaders: Record<string, string> = {};
            for (const h of entry.request.headers) {
                rawHeaders[h.name.toLowerCase()] = h.value;
            }
            const maskedHeaders = maskSensitive(rawHeaders) as Record<string, string>;

            const rawBody: unknown = JSON.parse(entry.request.postData?.text || '{}');
            const parsedReq = assertSchema(
                productEventsRequestSchema,
                rawBody,
                'Proxyman HAR /analytics/events/ request'
            );

            const resText =
                entry.response.content?.encoding === 'base64'
                    ? Buffer.from(entry.response.content.text || '', 'base64').toString('utf8')
                    : entry.response.content?.text || '{}';
            const parsedRes = assertSchema(
                productEventsResponseSchema,
                JSON.parse(resText),
                'Proxyman HAR /analytics/events/ response'
            );

            return {
                startedAt: entry.startedDateTime || '',
                url: sanitizeUrlForLog(entry.request.url),
                status: entry.response.status,
                headers: maskedHeaders,
                events: parsedReq.events,
                response: parsedRes,
            };
        });
    } finally {
        if (fs.existsSync(outPath)) {
            fs.unlinkSync(outPath);
        }
    }
}

/**
 * Best-effort AppsFlyer HAR extractor (never throws on SSL-pinned, encrypted, or empty traffic).
 */
export function captureAppsFlyerEventsFromProxyman(): CapturedAppsFlyerEvent[] {
    const outPath = path.join(os.tmpdir(), `appds-proxyman-af-${process.pid}-${Date.now()}.har`);
    try {
        try {
            execFileSync(
                PROXYMAN_CLI,
                [
                    'export-log',
                    '--mode',
                    'domains',
                    '--domains',
                    'appsflyer.com,appsflyersdk.com',
                    '--format',
                    'har',
                    '--output',
                    outPath,
                ],
                { encoding: 'utf8', timeout: 15_000, stdio: 'pipe' }
            );
        } catch {
            return [];
        }

        if (!fs.existsSync(outPath)) {
            return [];
        }

        const rawHar = JSON.parse(fs.readFileSync(outPath, 'utf8')) as { log?: { entries?: HarEntry[] } };
        const entries = rawHar.log?.entries ?? [];
        const results: CapturedAppsFlyerEvent[] = [];

        for (const entry of entries) {
            if (entry.request.method !== 'POST' || entry.response.status <= 0) {
                continue;
            }
            let eventName: string | null = null;
            const bodyText = entry.request.postData?.text;
            if (bodyText) {
                try {
                    const parsed = JSON.parse(bodyText) as Record<string, unknown>;
                    if (typeof parsed.eventName === 'string') {
                        eventName = parsed.eventName;
                    } else if (typeof parsed.event_name === 'string') {
                        eventName = parsed.event_name;
                    }
                } catch {
                    // AppsFlyer payloads may be encrypted/compressed; best-effort treat eventName as unreadable
                    eventName = null;
                }
            }
            results.push({
                startedAt: entry.startedDateTime || '',
                url: sanitizeUrlForLog(entry.request.url),
                status: entry.response.status,
                eventName,
            });
        }

        return results;
    } catch {
        return [];
    } finally {
        if (fs.existsSync(outPath)) {
            fs.unlinkSync(outPath);
        }
    }
}
