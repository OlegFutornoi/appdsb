#!/usr/bin/env node
/**
 * Heuristic Changed-Spec Selector for APPDS (`npm run tests:affected`).
 *
 * Implements Stripe Minions "shift feedback left" heuristic test selection:
 * inspects git changed/untracked files (or explicit --files), maps them to
 * runnable Playwright / Mobile / E2E specs, checks hardware/env readiness,
 * and outputs bounded, prod-safe `dev` verification commands (with optional --repeat-each).
 *
 * Usage:
 *   node scripts/select-affected-tests.mjs [--base <ref>] [--files f1,f2] [--repeat-each=2] [--env=dev] [--json]
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const repoRoot = process.cwd();
const argv = process.argv.slice(2);

let baseRef = null;
let explicitFiles = null;
let repeatEach = 1;
let maxDependent = 5;
let targetEnv = 'dev';
let envRootDir = repoRoot;
let outputJson = false;

for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') {
        outputJson = true;
    } else if (arg === '--help' || arg === '-h') {
        console.log(
            'Usage: node scripts/select-affected-tests.mjs [--base <ref>] [--files a.ts,b.ts] [--repeat-each=1..5] [--max-dependent=5] [--env=dev|staging] [--env-dir=<dir>] [--json]'
        );
        process.exit(0);
    } else if (arg.startsWith('--base=')) {
        baseRef = arg.slice('--base='.length).trim();
    } else if (arg === '--base' && argv[i + 1]) {
        baseRef = argv[++i].trim();
    } else if (arg.startsWith('--max-dependent=')) {
        maxDependent = Number.parseInt(arg.slice('--max-dependent='.length), 10);
    } else if (arg === '--max-dependent' && argv[i + 1]) {
        maxDependent = Number.parseInt(argv[++i], 10);
    } else if (arg.startsWith('--env-dir=')) {
        envRootDir = path.resolve(repoRoot, arg.slice('--env-dir='.length).trim());
    } else if (arg === '--env-dir' && argv[i + 1]) {
        envRootDir = path.resolve(repoRoot, argv[++i].trim());
    } else if (arg.startsWith('--files=')) {
        explicitFiles = arg
            .slice('--files='.length)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
    } else if (arg === '--files' && argv[i + 1]) {
        explicitFiles = argv[++i]
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
    } else if (arg.startsWith('--repeat-each=')) {
        repeatEach = Number.parseInt(arg.slice('--repeat-each='.length), 10);
    } else if (arg === '--repeat-each' && argv[i + 1]) {
        repeatEach = Number.parseInt(argv[++i], 10);
    } else if (arg.startsWith('--env=')) {
        targetEnv = arg.slice('--env='.length).trim().toLowerCase();
    } else if (arg === '--env' && argv[i + 1]) {
        targetEnv = argv[++i].trim().toLowerCase();
    } else {
        console.error(`[select-affected-tests] Unknown argument "${arg}".`);
        process.exit(1);
    }
}

if (targetEnv === 'prod') {
    console.error('[select-affected-tests] SAFETY BLOCK: Automated heuristic execution is forbidden on prod.');
    process.exit(1);
}
if (!['dev', 'staging'].includes(targetEnv)) {
    console.error(`[select-affected-tests] Invalid --env="${targetEnv}". Expected dev or staging.`);
    process.exit(1);
}
if (!Number.isInteger(repeatEach) || repeatEach < 1 || repeatEach > 5) {
    console.error(`[select-affected-tests] Invalid --repeat-each="${repeatEach}". Expected 1..5.`);
    process.exit(1);
}
if (!Number.isInteger(maxDependent) || maxDependent < 0 || maxDependent > 50) {
    console.error(`[select-affected-tests] Invalid --max-dependent="${maxDependent}". Expected 0..50.`);
    process.exit(1);
}
if (baseRef && baseRef.startsWith('-')) {
    console.error(`[select-affected-tests] Invalid --base="${baseRef}". Must be a git ref, not an option flag.`);
    process.exit(1);
}

function collectChangedFiles() {
    if (explicitFiles) {
        return [...new Set(explicitFiles)].sort();
    }
    const files = new Set();
    if (baseRef) {
        const out = execFileSync('git', ['diff', '--name-only', `${baseRef}...HEAD`], {
            cwd: repoRoot,
            encoding: 'utf8',
        }).trim();
        for (const f of out.split(/\r?\n/).filter(Boolean)) files.add(f);
    } else {
        const status = execFileSync('git', ['status', '--porcelain=v1', '-uall'], {
            cwd: repoRoot,
            encoding: 'utf8',
        }).trimEnd();
        for (const line of status.split(/\r?\n/).filter(Boolean)) {
            const code = line.slice(0, 2);
            if (code.includes('D')) continue;
            let f = line.slice(3).trim();
            if (f.includes(' -> ')) f = f.split(' -> ')[1].trim();
            if (f.startsWith('"') && f.endsWith('"')) f = f.slice(1, -1);
            files.add(f);
        }
    }
    return [...files].sort();
}

function detectIosDeviceAttached() {
    if (process.platform !== 'darwin') return false;
    try {
        const out = execFileSync('xcrun', ['xctrace', 'list', 'devices'], {
            encoding: 'utf8',
            timeout: 5000,
            stdio: ['ignore', 'pipe', 'ignore'],
        });
        // Look for physical iPhone lines outside "== Simulators =="
        const beforeSimulators = out.split('== Simulators ==')[0] || '';
        return /iPhone/i.test(beforeSimulators);
    } catch {
        return false;
    }
}

function quoteArg(p) {
    return `'${p.replace(/'/g, "'\\''")}'`;
}

const REVERSE_IMPORT_TRIGGER_RE =
    /(?:^tests\/.*\/(?:support|pages|screens)\/|^shared\/(?:api\/(?:ds|dsb)\/|web\/)).*\.ts$/;

const ALIAS_PREFIXES = [
    ['@tests/', 'tests/'],
    ['@shared/', 'shared/'],
    ['@config/', 'config/'],
    ['@ds/', 'tests/mobile/ds/'],
    ['@dsb/', 'tests/mobile/dsb/'],
];

function stripTsExt(p) {
    return p.replace(/\.(?:ts|tsx|js|mjs|cjs)$/, '');
}

function resolveImportSpecifier(fromRelFile, specifier) {
    if (!specifier) return null;
    for (const [alias, target] of ALIAS_PREFIXES) {
        if (specifier.startsWith(alias)) {
            return stripTsExt(target + specifier.slice(alias.length));
        }
    }
    if (specifier.startsWith('.')) {
        const fromDir = path.dirname(fromRelFile);
        const joined = path.posix.normalize(path.posix.join(fromDir.split(path.sep).join('/'), specifier));
        return stripTsExt(joined);
    }
    return null;
}

function walkTsFiles(dirRel, acc = []) {
    const abs = path.join(repoRoot, dirRel);
    if (!fs.existsSync(abs)) return acc;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
        const childRel = path.posix.join(dirRel, entry.name);
        if (entry.isDirectory()) {
            walkTsFiles(childRel, acc);
        } else if (entry.isFile() && entry.name.endsWith('.ts')) {
            acc.push(childRel);
        }
    }
    return acc;
}

function extractImports(relFile) {
    const full = path.join(repoRoot, relFile);
    if (!fs.existsSync(full)) return { imports: [], isSmoke: false };
    const content = fs.readFileSync(full, 'utf8');
    const specs = [];
    const re = /\b(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;
    let m;
    while ((m = re.exec(content)) !== null) {
        const resolved = resolveImportSpecifier(relFile, m[1]);
        if (resolved) specs.push(resolved);
    }
    return { imports: specs, isSmoke: content.includes('@smoke') };
}

function stemKeysFor(relFile) {
    const stem = stripTsExt(relFile.split(path.sep).join('/'));
    if (stem.endsWith('/index')) {
        return [stem, stem.slice(0, -'/index'.length)];
    }
    return [stem];
}

function findDependentSpecs(changedFilesList, directSpecsSet, cap) {
    const triggerFiles = changedFilesList.filter((f) => REVERSE_IMPORT_TRIGGER_RE.test(f));
    if (triggerFiles.length === 0 || cap <= 0) return [];

    // Scan both tests/ and shared/ so 2-hop chains through shared/ (e.g. schemas/*.ts -> *Api.ts -> *.spec.ts) resolve
    const allTsFiles = [...walkTsFiles('tests'), ...walkTsFiles('shared')];
    const reverseMap = new Map(); // importedStem -> Set<importerRelFile>
    const smokeSet = new Set();

    for (const rel of allTsFiles) {
        const { imports, isSmoke } = extractImports(rel);
        if (isSmoke) smokeSet.add(rel);
        for (const imp of imports) {
            if (!reverseMap.has(imp)) reverseMap.set(imp, new Set());
            reverseMap.get(imp).add(rel);
        }
    }

    const candidates = new Map(); // specRel -> { hop, isSmoke }
    const hop1Nodes = new Set();

    for (const trigger of triggerFiles) {
        for (const key of stemKeysFor(trigger)) {
            for (const importer of reverseMap.get(key) || []) {
                if (importer.endsWith('.spec.ts')) {
                    if (!directSpecsSet.has(importer) && !candidates.has(importer)) {
                        candidates.set(importer, { hop: 1, isSmoke: smokeSet.has(importer) });
                    }
                } else {
                    hop1Nodes.add(importer);
                }
            }
        }
    }

    // 2nd hop (e.g. shared/api/ds/schemas/*.ts -> shared/api/ds/*Api.ts -> *.spec.ts, or shared -> support -> spec)
    for (const mid of hop1Nodes) {
        for (const key of stemKeysFor(mid)) {
            for (const importer of reverseMap.get(key) || []) {
                if (importer.endsWith('.spec.ts') && !directSpecsSet.has(importer) && !candidates.has(importer)) {
                    candidates.set(importer, { hop: 2, isSmoke: smokeSet.has(importer) });
                }
            }
        }
    }

    return [...candidates.entries()]
        .sort((a, b) => {
            if (a[1].hop !== b[1].hop) return a[1].hop - b[1].hop;
            if (a[1].isSmoke !== b[1].isSmoke) return a[1].isSmoke ? -1 : 1;
            return a[0].localeCompare(b[0]);
        })
        .slice(0, cap)
        .map(([spec]) => spec);
}

const changedFiles = collectChangedFiles();
const envFileExists = fs.existsSync(path.join(envRootDir, `.env.${targetEnv}`));
const excludeMutating = targetEnv !== 'dev';

const groups = {
    infra: [],
    api: [],
    crm: [],
    hr: [],
    mobile: [],
    e2e: [],
};

function addSpecToGroup(file) {
    if (file.startsWith('tests/api/infra/')) {
        if (!groups.infra.includes(file)) groups.infra.push(file);
    } else if (file.startsWith('tests/api/')) {
        if (!groups.api.includes(file)) groups.api.push(file);
    } else if (/^tests\/web\/(?:ds|dsb)\/crm\//.test(file)) {
        if (!groups.crm.includes(file)) groups.crm.push(file);
    } else if (/^tests\/web\/(?:ds|dsb)\/hr\//.test(file)) {
        if (!groups.hr.includes(file)) groups.hr.push(file);
    } else if (file.startsWith('tests/mobile/')) {
        if (!groups.mobile.includes(file)) groups.mobile.push(file);
    } else if (file.startsWith('tests/e2e/')) {
        if (!groups.e2e.includes(file)) groups.e2e.push(file);
    }
}

const directSpecs = new Set();
for (const file of changedFiles) {
    if (!file.endsWith('.spec.ts')) continue;
    // Skip files removed on disk when using --files or stale diff
    if (!explicitFiles && !fs.existsSync(path.join(repoRoot, file))) continue;
    directSpecs.add(file);
    addSpecToGroup(file);
}

const dependentSpecs = findDependentSpecs(
    changedFiles,
    directSpecs,
    Number.isInteger(maxDependent) && maxDependent >= 0 ? maxDependent : 5
);
for (const depSpec of dependentSpecs) {
    addSpecToGroup(depSpec);
}

const hasInfraCodeChange = changedFiles.some((f) => /^(scripts\/|shared\/|config\/|eslint\.config\.mjs)/.test(f));
const commands = [];
const skipped = [];

const repeatFlag = repeatEach > 1 ? ` --repeat-each=${repeatEach}` : '';

// Infra specs always run offline safely
if (groups.infra.length > 0 || hasInfraCodeChange) {
    commands.push({
        group: 'infra',
        specs: groups.infra.length > 0 ? groups.infra : ['tests/api/infra'],
        cmd: `TEST_ENV=${targetEnv} npx playwright test --config=./config/playwright.config.ts --project=api tests/api/infra`,
        requiresEnvFile: false,
    });
}

// Live Playwright API / CRM / HR specs
for (const proj of ['api', 'crm', 'hr']) {
    const specs = groups[proj];
    if (specs.length === 0) continue;
    if (!envFileExists) {
        skipped.push({
            group: proj,
            specs,
            reason: `SKIPPED_MISSING_ENV_FILE (.env.${targetEnv} not found)`,
        });
        continue;
    }
    const specArgs = specs.map(quoteArg).join(' ');
    const mutatingGuard = excludeMutating ? " --grep-invert '@mutating(?![a-zA-Z0-9_])'" : '';
    commands.push({
        group: proj,
        specs,
        cmd: `TEST_ENV=${targetEnv} CLEANUP_AFTER_TEST=true npx playwright test --config=./config/playwright.config.ts --project=${proj}${repeatFlag}${mutatingGuard} ${specArgs}`,
        requiresEnvFile: true,
    });
}

// Mobile & E2E require real iOS device
if (groups.mobile.length > 0 || groups.e2e.length > 0) {
    const hasDevice = detectIosDeviceAttached();
    const hwSpecs = [...groups.mobile, ...groups.e2e];
    if (!hasDevice) {
        skipped.push({
            group: 'mobile_e2e',
            specs: hwSpecs,
            reason: 'SKIPPED_NO_IOS_DEVICE (no physical iPhone detected via xctrace)',
        });
    } else if (!envFileExists) {
        skipped.push({
            group: 'mobile_e2e',
            specs: hwSpecs,
            reason: `SKIPPED_MISSING_ENV_FILE (.env.${targetEnv} not found)`,
        });
    } else {
        const excludeFlag = excludeMutating ? ' --exclude=@mutating' : '';
        for (const s of hwSpecs) {
            commands.push({
                group: s.startsWith('tests/e2e/') ? 'e2e' : 'mobile',
                specs: [s],
                cmd: `node scripts/run-tests.mjs --env=${targetEnv} --cleanup${excludeFlag} --spec=${quoteArg(s)}`,
                requiresEnvFile: true,
            });
        }
    }
}

const payload = {
    env: targetEnv,
    repeatEach,
    envFileExists,
    changedFilesCount: changedFiles.length,
    dependentSpecs,
    groups,
    commands,
    skipped,
};

if (outputJson) {
    console.log(JSON.stringify(payload, null, 2));
} else {
    console.log(`Affected Test Selection (env=${targetEnv}, repeat-each=${repeatEach})`);
    console.log(
        `Changed files: ${changedFiles.length} | Runnable command groups: ${commands.length} | Skipped: ${skipped.length}`
    );
    for (const c of commands) {
        console.log(`  [RUN:${c.group}] ${c.cmd}`);
    }
    for (const s of skipped) {
        console.log(`  [SKIP:${s.group}] ${s.reason} -> ${s.specs.join(', ')}`);
    }
}
