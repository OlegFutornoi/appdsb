import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cacheDir = path.resolve(__dirname, '..', 'docs', 'api', '.cache');

const rawArgs = process.argv.slice(2);
const productFlag = rawArgs
    .find((a) => a.startsWith('--product='))
    ?.split('=')[1]
    ?.toLowerCase();
const query = (rawArgs.find((a) => !a.startsWith('--')) || '').toLowerCase();

if (!query) {
    console.error('Usage: npm run api:lookup -- <path-or-keyword> [--product=ds|dsb]');
    process.exit(1);
}

const products = productFlag ? [productFlag] : ['ds', 'dsb'];
const specs = [];

for (const id of products) {
    const specPath = path.join(cacheDir, `${id}-openapi.json`);
    if (fs.existsSync(specPath)) {
        specs.push({ id: id.toUpperCase(), spec: JSON.parse(fs.readFileSync(specPath, 'utf8')) });
    }
}

if (specs.length === 0) {
    console.error('OpenAPI cache missing. Run `npm run api:sync -- --refresh` first.');
    process.exit(1);
}

function resolveSchema(definitions, schema, depth = 0) {
    if (!schema || depth > 4) return schema;
    if (schema.$ref) {
        const name = schema.$ref.replace(/^#\/(definitions|components\/schemas)\//, '');
        const def = definitions[name];
        return def ? resolveSchema(definitions, def, depth + 1) : { $ref: name };
    }
    if (schema.type === 'array' && schema.items) {
        return { type: 'array', items: resolveSchema(definitions, schema.items, depth + 1) };
    }
    if (schema.properties) {
        const props = {};
        for (const [k, v] of Object.entries(schema.properties)) {
            props[k] = resolveSchema(definitions, v, depth + 1);
        }
        return { ...schema, properties: props };
    }
    return schema;
}

let matches = 0;
for (const { id, spec } of specs) {
    const definitions = spec.definitions || spec.components?.schemas || {};
    for (const [p, methods] of Object.entries(spec.paths || {})) {
        for (const [m, op] of Object.entries(methods)) {
            if (m === 'parameters') continue;
            const haystack = `${m} ${p} ${op.summary || ''} ${(op.tags || []).join(' ')}`.toLowerCase();
            if (!haystack.includes(query)) continue;
            matches++;
            console.log(`\n=== [${id}] ${m.toUpperCase()} ${p} ===`);
            if (op.summary) console.log(`Summary: ${op.summary}`);
            const params = [...(methods.parameters || []), ...(op.parameters || [])];
            for (const param of params) {
                if (param.in === 'body') {
                    console.log('Body:', JSON.stringify(resolveSchema(definitions, param.schema), null, 2));
                } else {
                    console.log(
                        `Param [${param.in}] ${param.name}${param.required ? '*' : ''}: ${param.type || param.schema?.type || ''}`
                    );
                }
            }
            const reqBodySchema = op.requestBody?.content?.['application/json']?.schema;
            if (reqBodySchema) {
                console.log('Body:', JSON.stringify(resolveSchema(definitions, reqBodySchema), null, 2));
            }
            const okResp = op.responses?.['200'] || op.responses?.['201'];
            const respSchema = okResp?.schema || okResp?.content?.['application/json']?.schema;
            if (respSchema) {
                console.log('Response 2xx:', JSON.stringify(resolveSchema(definitions, respSchema), null, 2));
            }
            if (matches >= 10) {
                console.log('\n... (showing first 10 matches, narrow your keyword or add --product=ds|dsb)');
                process.exit(0);
            }
        }
    }
}

if (matches === 0) {
    console.log(`No endpoints matching "${query}".`);
}
