import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const cacheDir = path.join(root, 'docs', 'api', '.cache');
const specPath = path.join(cacheDir, 'ds-openapi.json');

// Read .env for DS_SWAGGER_URL if --refresh flag is passed
function loadEnv() {
    const map = new Map();
    const targetEnv = (process.env.TEST_ENV || 'dev').toLowerCase();
    for (const file of ['.env', `.env.${targetEnv}`]) {
        const envPath = path.join(root, file);
        if (!fs.existsSync(envPath)) continue;
        for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) continue;
            const idx = trimmed.indexOf('=');
            if (idx > 0) map.set(trimmed.slice(0, idx).trim(), trimmed.slice(idx + 1).trim());
        }
    }
    return { map, targetEnv };
}

if (process.argv.includes('--refresh') || !fs.existsSync(specPath)) {
    const { map } = loadEnv();
    const url = process.env.DS_SWAGGER_URL || map.get('DS_SWAGGER_URL');
    if (!url) {
        console.error('Missing DS_SWAGGER_URL in .env');
        process.exit(1);
    }
    fs.mkdirSync(cacheDir, { recursive: true });
    console.log('Downloading OpenAPI schema from DS_SWAGGER_URL...');
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) {
        console.error(`Failed to fetch Swagger: HTTP ${res.status}`);
        process.exit(1);
    }
    const text = await res.text();
    fs.writeFileSync(specPath, text, 'utf8');
    console.log(`Saved ${specPath}`);
}

const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
const definitions = spec.definitions || {};

function resolveRef(schema, depth = 0) {
    if (!schema || depth > 3) return schema;
    if (schema.$ref) {
        const name = schema.$ref.replace('#/definitions/', '');
        const def = definitions[name];
        if (!def) return { $ref: name };
        return resolveRef(def, depth + 1);
    }
    return schema;
}

function summarizeSchema(schema) {
    const s = resolveRef(schema);
    if (!s) return 'none';
    if (s.type === 'array') {
        return `Array<${summarizeSchema(s.items)}>`;
    }
    if (s.properties) {
        const req = new Set(s.required || []);
        const fields = Object.entries(s.properties).map(([k, v]) => {
            const type = v.$ref ? v.$ref.replace('#/definitions/', '') : v.type || 'any';
            const enumHint = v.enum ? ` (${v.enum.slice(0, 6).join('|')}${v.enum.length > 6 ? '|…' : ''})` : '';
            return `${k}${req.has(k) ? '*' : ''}: ${type}${enumHint}`;
        });
        return `{ ${fields.join(', ')} }`;
    }
    return s.type || 'object';
}

// 1. Build docs/api/ds-api-overview.md
const byTag = new Map();
let totalOps = 0;

for (const [p, methods] of Object.entries(spec.paths || {})) {
    for (const [m, op] of Object.entries(methods)) {
        if (m === 'parameters') continue;
        totalOps++;
        const tag = (op.tags && op.tags[0]) || p.split('/')[1] || 'other';
        if (!byTag.has(tag)) byTag.set(tag, []);
        byTag.get(tag).push({
            method: m.toUpperCase(),
            path: p,
            summary: (op.summary || op.operationId || '').replace(/\s+/g, ' ').trim(),
        });
    }
}

const overviewLines = [
    `# Towork / До Справи API Catalog (DEV)`,
    ``,
    `- **Base URL:** \`https://${spec.host}${spec.basePath}\``,
    `- **Auth:** \`Authorization: Bearer <token>\``,
    `- **Coverage:** ${Object.keys(spec.paths || {}).length} paths, ${totalOps} operations, ${Object.keys(definitions).length} schemas`,
    `- **Inspect any endpoint schema:** \`npm run api:lookup -- <path-or-keyword>\``,
    `- **Refresh schema:** \`npm run api:sync -- --refresh\``,
    ``,
];

for (const [tag, ops] of [...byTag.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    overviewLines.push(`## ${tag} (${ops.length})`, ``, `| Method | Path | Summary |`, `| --- | --- | --- |`);
    for (const op of ops) {
        overviewLines.push(`| \`${op.method}\` | \`${op.path}\` | ${op.summary} |`);
    }
    overviewLines.push(``);
}

fs.writeFileSync(path.join(root, 'docs', 'api', 'ds-api-overview.md'), overviewLines.join('\n'), 'utf8');

// 2. Build docs/api/ds-api-key-contracts.md for the core Auth & Admin <-> Mobile E2E endpoints
const keyPatterns = [
    '/v1/users/login/',
    '/v1/users/otp/request/',
    '/v1/users/otp/verify/',
    '/v1/users/sales-manager/otp/request/',
    '/v1/users/sales-manager/otp/verify/',
    '/v1/orders/external/',
    '/v1/orders/external/{id}/change-status/',
    '/v1/orders/external/{id}/shifts/',
    '/v1/orders/apply-requests/',
    '/v1/orders/open-shift/{id}/open/',
    '/v1/orders/contractor/shifts/apply/',
    '/v1/orders/contractor/shifts/my/',
    '/v1/orders/contractor/shifts/{id}/transit/',
    '/v1/orders/contractor/shifts/{id}/withdraw/',
    '/v1/orders/contractor-shifts/{id}/{action}-security-check/',
    '/v1/mobile/invites/orders/',
    '/v1/mobile/invites/{id}/',
    '/v1/users/agent/orders/contractor-shift/{contractor_shift_id}/status/',
    '/v1/users/supervisor/orders/contractor-shift/{contractor_shift_id}/status/',
    '/v1/users/contractor/me/',
    '/v1/users/crm/contractors/',
];

const contractLines = [
    `# Towork / До Справи — Key Auth & Cross-System E2E Contracts`,
    ``,
    `Auto-generated from OpenAPI spec. Fields marked with \`*\` are required.`,
    `For any other endpoint, run \`npm run api:lookup -- <keyword>\`.`,
    ``,
];

for (const p of keyPatterns) {
    const methods = spec.paths?.[p];
    if (!methods) continue;
    for (const [m, op] of Object.entries(methods)) {
        if (m === 'parameters') continue;
        const mergedParams = new Map();
        for (const x of [...(methods.parameters || []), ...(op.parameters || [])]) {
            mergedParams.set(`${x.in}:${x.name}`, x);
        }
        const params = [...mergedParams.values()];
        const bodyParam = params.find((x) => x.in === 'body');
        const queryParams = params.filter((x) => x.in === 'query');
        const pathParams = params.filter((x) => x.in === 'path');
        const okResp = op.responses?.['200'] || op.responses?.['201'] || op.responses?.['204'];

        contractLines.push(`### \`${m.toUpperCase()} ${p}\``);
        if (op.summary) contractLines.push(`> ${op.summary.replace(/\s+/g, ' ').trim()}`);
        if (pathParams.length) {
            contractLines.push(`- **Path params:** ${pathParams.map((x) => `\`${x.name}\` (${x.type})`).join(', ')}`);
        }
        if (queryParams.length) {
            contractLines.push(
                `- **Query params:** ${queryParams.map((x) => `\`${x.name}${x.required ? '*' : ''}\` (${x.type})`).join(', ')}`
            );
        }
        if (bodyParam?.schema) {
            contractLines.push(`- **Request body:** \`${summarizeSchema(bodyParam.schema)}\``);
        }
        if (okResp?.schema) {
            contractLines.push(`- **Response (2xx):** \`${summarizeSchema(okResp.schema)}\``);
        }
        contractLines.push(``);
    }
}

fs.writeFileSync(path.join(root, 'docs', 'api', 'ds-api-key-contracts.md'), contractLines.join('\n'), 'utf8');
console.log(`Generated docs/api/ds-api-overview.md (${totalOps} ops) and docs/api/ds-api-key-contracts.md.`);
