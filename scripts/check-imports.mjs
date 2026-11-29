import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const SCAN_DIRS = ['tests', 'shared', 'config', 'scripts'];
const DEEP_RELATIVE_RE = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?from\s+)?['"](\.\.\/\.\.\/[^'"]+)['"]/g;

function walkTsFiles(dirPath) {
    if (!fs.existsSync(dirPath)) return [];
    const results = [];
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
        const full = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
            results.push(...walkTsFiles(full));
        } else if (entry.isFile() && entry.name.endsWith('.ts')) {
            results.push(full);
        }
    }
    return results.sort();
}

const violations = [];

for (const dir of SCAN_DIRS) {
    for (const file of walkTsFiles(path.join(root, dir))) {
        const rel = path.relative(root, file).split(path.sep).join('/');
        const content = fs.readFileSync(file, 'utf8');
        DEEP_RELATIVE_RE.lastIndex = 0;
        let match;
        while ((match = DEEP_RELATIVE_RE.exec(content)) !== null) {
            const lineNumber = content.slice(0, match.index).split('\n').length;
            violations.push(
                `${rel}:${lineNumber} — forbidden deep relative import "${match[1]}". Use path alias (@config/*, @shared/*, @ds/*, @dsb/*, @tests/*).`
            );
        }
    }
}

if (violations.length > 0) {
    console.error('[imports:check] FAILED — deep relative imports detected:');
    for (const v of violations) {
        console.error(`  - ${v}`);
    }
    process.exit(1);
}

console.log('[imports:check] OK — zero deep relative imports found.');
