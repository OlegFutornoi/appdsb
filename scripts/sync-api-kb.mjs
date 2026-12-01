import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const cacheDir = path.join(root, 'docs', 'api', '.cache');
const refreshFlag = process.argv.includes('--refresh');

const PRODUCT_CONFIGS = [
    {
        id: 'ds',
        title: 'Towork / До Справи (DS)',
        envVar: 'DS_SWAGGER_URL',
        cacheFile: 'ds-openapi.json',
        overviewFile: 'ds-api-overview.md',
        contractsFile: 'ds-api-key-contracts.md',
        keyPatterns: [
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
        ],
    },
    {
        id: 'dsb',
        title: 'До Справи Бізнес (DSB)',
        envVar: 'DSB_SWAGGER_URL',
        cacheFile: 'dsb-openapi.json',
        overviewFile: 'dsb-api-overview.md',
        contractsFile: 'dsb-api-key-contracts.md',
        keyPatterns: [
            '/v1/users/login/',
            '/v1/users/otp/request/',
            '/v1/users/otp/verify/',
            '/v1/tenants/me/',
            '/v1/tenants/billing/dashboard/',
            '/v1/tenants/billing/snapshots/',
            '/v1/tenants/billing/snapshots/{id}/',
            '/v1/tenants/dashboard/overview/',
            '/v1/tenants/dashboard/locations/',
            '/v1/tenants/dashboard/people/',
            '/v1/tenants/dashboard/people/locations/',
            '/v1/tenants/dashboard/people/categories/',
            '/v1/tenants/dashboard/outcomes/',
            '/v1/orders/external/',
            '/v1/orders/external/{id}/change-status/',
            '/v1/orders/contractor/shifts/apply/',
            '/v1/orders/contractor/shifts/{id}/transit/',
        ],
    },
];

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

function getDefinitions(spec) {
    return spec.definitions || spec.components?.schemas || {};
}

function resolveRef(definitions, schema, depth = 0) {
    if (!schema || depth > 3) return schema;
    if (schema.$ref) {
        const name = schema.$ref.replace(/^#\/(definitions|components\/schemas)\//, '');
        const def = definitions[name];
        if (!def) return { $ref: name };
        return resolveRef(definitions, def, depth + 1);
    }
    return schema;
}

function summarizeSchema(definitions, schema) {
    const s = resolveRef(definitions, schema);
    if (!s) return 'none';
    if (s.type === 'array') {
        return `Array<${summarizeSchema(definitions, s.items)}>`;
    }
    if (s.properties) {
        const req = new Set(s.required || []);
        const fields = Object.entries(s.properties).map(([k, v]) => {
            const type = v.$ref ? v.$ref.replace(/^#\/(definitions|components\/schemas)\//, '') : v.type || 'any';
            const enumHint = v.enum ? ` (${v.enum.slice(0, 6).join('|')}${v.enum.length > 6 ? '|…' : ''})` : '';
            return `${k}${req.has(k) ? '*' : ''}: ${type}${enumHint}`;
        });
        return `{ ${fields.join(', ')} }`;
    }
    return s.type || 'object';
}

async function syncProduct(cfg, envMap) {
    const specPath = path.join(cacheDir, cfg.cacheFile);
    if (refreshFlag || !fs.existsSync(specPath)) {
        const url = process.env[cfg.envVar] || envMap.get(cfg.envVar);
        if (!url) {
            console.log(`Skipping ${cfg.id.toUpperCase()}: ${cfg.envVar} is not set.`);
            return false;
        }
        fs.mkdirSync(cacheDir, { recursive: true });
        console.log(`Downloading OpenAPI schema from ${cfg.envVar}...`);
        const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
        if (!res.ok) {
            console.error(`Failed to fetch ${cfg.envVar}: HTTP ${res.status}`);
            process.exit(1);
        }
        const text = await res.text();
        fs.writeFileSync(specPath, text, 'utf8');
        console.log(`Saved ${specPath}`);
    }

    const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
    const definitions = getDefinitions(spec);
    const baseUrl = spec.host ? `https://${spec.host}${spec.basePath || ''}` : spec.servers?.[0]?.url || '(see .env)';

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
        `# ${cfg.title} API Catalog (DEV)`,
        ``,
        `- **Base URL:** \`${baseUrl}\``,
        `- **Auth:** \`Authorization: Bearer <token>\``,
        `- **Coverage:** ${Object.keys(spec.paths || {}).length} paths, ${totalOps} operations, ${Object.keys(definitions).length} schemas`,
        `- **Inspect any endpoint schema:** \`npm run api:lookup -- <path-or-keyword> [--product=${cfg.id}]\``,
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

    fs.writeFileSync(path.join(root, 'docs', 'api', cfg.overviewFile), overviewLines.join('\n'), 'utf8');

    const contractLines = [
        `# ${cfg.title} — Key Auth & Cross-System E2E Contracts`,
        ``,
        `Auto-generated from OpenAPI spec. Fields marked with \`*\` are required.`,
        `For any other endpoint, run \`npm run api:lookup -- <keyword> --product=${cfg.id}\`.`,
        ``,
    ];

    for (const p of cfg.keyPatterns) {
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
            const bodySchema = bodyParam?.schema || op.requestBody?.content?.['application/json']?.schema;
            const queryParams = params.filter((x) => x.in === 'query');
            const pathParams = params.filter((x) => x.in === 'path');
            const okResp = op.responses?.['200'] || op.responses?.['201'] || op.responses?.['204'];
            const respSchema = okResp?.schema || okResp?.content?.['application/json']?.schema;

            contractLines.push(`### \`${m.toUpperCase()} ${p}\``);
            if (op.summary) contractLines.push(`> ${op.summary.replace(/\s+/g, ' ').trim()}`);
            if (pathParams.length) {
                contractLines.push(
                    `- **Path params:** ${pathParams.map((x) => `\`${x.name}\` (${x.type || x.schema?.type || 'string'})`).join(', ')}`
                );
            }
            if (queryParams.length) {
                contractLines.push(
                    `- **Query params:** ${queryParams.map((x) => `\`${x.name}${x.required ? '*' : ''}\` (${x.type || x.schema?.type || 'string'})`).join(', ')}`
                );
            }
            if (bodySchema) {
                contractLines.push(`- **Request body:** \`${summarizeSchema(definitions, bodySchema)}\``);
            }
            if (respSchema) {
                contractLines.push(`- **Response (2xx):** \`${summarizeSchema(definitions, respSchema)}\``);
            }
            contractLines.push(``);
        }
    }

    fs.writeFileSync(path.join(root, 'docs', 'api', cfg.contractsFile), contractLines.join('\n'), 'utf8');
    console.log(`Generated docs/api/${cfg.overviewFile} (${totalOps} ops) and docs/api/${cfg.contractsFile}.`);
    return true;
}

const { map } = loadEnv();
const productArg = process.argv
    .find((a) => a.startsWith('--product='))
    ?.split('=')[1]
    ?.toLowerCase();
const targets = productArg ? PRODUCT_CONFIGS.filter((c) => c.id === productArg) : PRODUCT_CONFIGS;

if (targets.length === 0) {
    console.error(`Unknown --product="${productArg}". Expected "ds" or "dsb".`);
    process.exit(1);
}

let syncedCount = 0;
for (const cfg of targets) {
    const ok = await syncProduct(cfg, map);
    if (ok) syncedCount++;
}

if (syncedCount === 0) {
    console.error('No OpenAPI schemas synced. Configure DS_SWAGGER_URL and/or DSB_SWAGGER_URL in .env.<env>.');
    process.exit(1);
}
