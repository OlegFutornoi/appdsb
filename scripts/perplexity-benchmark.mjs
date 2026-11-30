import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

/**
 * Phase 0 Industry Benchmark CLI (`npm run research:benchmark -- "<problem>" [--stack="..."] [--max-results=5]`).
 *
 * Uses Perplexity Search API (`POST https://api.perplexity.ai/search`, works with free/sign-up credits)
 * to retrieve up-to-date production patterns, pitfalls, and anti-patterns from engineering blogs, docs,
 * and GitHub issues. Enforces strict local anonymization before sending any text externally.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

function loadPerplexityKey() {
    if (process.env.PERPLEXITY_API_KEY) return process.env.PERPLEXITY_API_KEY.trim();
    const envPath = path.join(root, '.env');
    if (fs.existsSync(envPath)) {
        const parsed = dotenv.parse(fs.readFileSync(envPath, 'utf8'));
        if (parsed.PERPLEXITY_API_KEY) return parsed.PERPLEXITY_API_KEY.trim();
    }
    return '';
}

function parseArgs(argv) {
    const opts = {
        stack: 'Playwright, WebdriverIO, Appium XCUITest, TypeScript, Zod',
        maxResults: 5,
        topicParts: [],
    };
    for (const arg of argv) {
        if (arg.startsWith('--stack=')) {
            opts.stack = arg.slice('--stack='.length).trim();
        } else if (arg.startsWith('--max-results=')) {
            const n = Number(arg.slice('--max-results='.length).trim());
            if (Number.isInteger(n) && n >= 1 && n <= 10) opts.maxResults = n;
        } else if (arg === '--help' || arg === '-h') {
            console.log(
                'Usage: npm run research:benchmark -- "<engineering problem>" [--stack="Playwright, TypeScript"] [--max-results=5]'
            );
            process.exit(0);
        } else {
            opts.topicParts.push(arg);
        }
    }
    return { ...opts, topic: opts.topicParts.join(' ').trim() };
}

/**
 * Blocks accidental internal data (company domains, phone numbers, emails, JWTs, API keys)
 * before sending any query to Perplexity.
 */
function sanitizeQuery(raw) {
    const forbidden = [/dospravy/i, /towork/i, /eco-n-tech/i, /fora/i, /pplx-/i, /eyJ[A-Za-z0-9_-]{10,}/];
    for (const pattern of forbidden) {
        if (pattern.test(raw)) {
            throw new Error(
                `[research:benchmark] SAFETY BLOCK: Query matched forbidden internal/secret pattern (${pattern}). Anonymize the prompt before sending to Perplexity.`
            );
        }
    }
    return raw.replace(/\+?\d{10,15}/g, '[PHONE]').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL]');
}

const opts = parseArgs(process.argv.slice(2));
if (!opts.topic) {
    console.error('[research:benchmark] ERROR: Provide an engineering topic/question.');
    process.exit(1);
}

const apiKey = loadPerplexityKey();
if (!apiKey) {
    console.error('[research:benchmark] ERROR: Missing PERPLEXITY_API_KEY in .env or environment.');
    process.exit(1);
}

const safeTopic = sanitizeQuery(opts.topic);
const safeStack = sanitizeQuery(opts.stack);
const query = `${safeStack}: ${safeTopic} best practices pitfalls anti-patterns`;

const res = await fetch('https://api.perplexity.ai/search', {
    method: 'POST',
    headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
    },
    body: JSON.stringify({
        query,
        max_results: opts.maxResults,
    }),
    signal: AbortSignal.timeout(30_000),
});

if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error(`[research:benchmark] Perplexity Search API failed (HTTP ${res.status}): ${errText.slice(0, 400)}`);
    process.exit(1);
}

const payload = await res.json();
const results = Array.isArray(payload?.results) ? payload.results : [];

if (results.length === 0) {
    console.log('[research:benchmark] No search results returned.');
    process.exit(0);
}

console.log(`=== Perplexity Industry Benchmark (${results.length} sources) ===`);
console.log(`Query: ${query}\n`);

for (let i = 0; i < results.length; i++) {
    const item = results[i];
    const title = item.title || '(untitled)';
    const date = item.date ? ` (${item.date})` : '';
    const url = item.url || '';
    const snippet = String(item.snippet || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 500);
    console.log(`${i + 1}. ${title}${date}`);
    if (url) console.log(`   URL: ${url}`);
    if (snippet) console.log(`   ${snippet}\n`);
}
