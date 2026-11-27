import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const specPath = path.resolve(__dirname, '..', 'docs', 'api', '.cache', 'ds-openapi.json');

const query = (process.argv[2] || '').toLowerCase();
if (!query) {
    console.error('Usage: npm run api:lookup -- <path-or-keyword>');
    process.exit(1);
}

if (!fs.existsSync(specPath)) {
    console.error('OpenAPI cache missing. Run `npm run api:sync -- --refresh` first.');
    process.exit(1);
}

const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
const definitions = spec.definitions || {};

function resolveSchema(schema, depth = 0) {
    if (!schema || depth > 4) return schema;
    if (schema.$ref) {
        const name = schema.$ref.replace('#/definitions/', '');
        const def = definitions[name];
        return def ? resolveSchema(def, depth + 1) : { $ref: name };
    }
    if (schema.type === 'array' && schema.items) {
        return { type: 'array', items: resolveSchema(schema.items, depth + 1) };
    }
    if (schema.properties) {
        const props = {};
        for (const [k, v] of Object.entries(schema.properties)) {
            props[k] = resolveSchema(v, depth + 1);
        }
        return { ...schema, properties: props };
    }
    return schema;
}

let matches = 0;
for (const [p, methods] of Object.entries(spec.paths || {})) {
    for (const [m, op] of Object.entries(methods)) {
        if (m === 'parameters') continue;
        const haystack = `${m} ${p} ${op.summary || ''} ${(op.tags || []).join(' ')}`.toLowerCase();
        if (!haystack.includes(query)) continue;
        matches++;
        console.log(`\n=== ${m.toUpperCase()} ${p} ===`);
        if (op.summary) console.log(`Summary: ${op.summary}`);
        const params = [...(methods.parameters || []), ...(op.parameters || [])];
        for (const param of params) {
            if (param.in === 'body') {
                console.log('Body:', JSON.stringify(resolveSchema(param.schema), null, 2));
            } else {
                console.log(`Param [${param.in}] ${param.name}${param.required ? '*' : ''}: ${param.type || ''}`);
            }
        }
        const okResp = op.responses?.['200'] || op.responses?.['201'];
        if (okResp?.schema) {
            console.log('Response 2xx:', JSON.stringify(resolveSchema(okResp.schema), null, 2));
        }
        if (matches >= 10) {
            console.log('\n... (showing first 10 matches, narrow your keyword for more details)');
            process.exit(0);
        }
    }
}

if (matches === 0) {
    console.log(`No endpoints matching "${query}".`);
}
