import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const VALID_ENVS = new Set(['dev', 'staging', 'prod']);
const VALID_TARGETS = new Set(['api', 'crm', 'hr', 'ds', 'dsb', 'e2e']);

function parseArgs(argv) {
    const opts = {
        env: null,
        target: null,
        tags: [],
        excludes: [],
        spec: null,
        repeatEach: null,
        cleanup: false,
        allowProdMutations: false,
        help: false,
    };

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--help' || arg === '-h') {
            opts.help = true;
        } else if (arg === '--cleanup') {
            opts.cleanup = true;
        } else if (arg === '--allow-prod-mutations') {
            opts.allowProdMutations = true;
        } else if (arg.startsWith('--repeat-each=')) {
            opts.repeatEach = Number.parseInt(arg.slice('--repeat-each='.length), 10);
        } else if (arg === '--repeat-each' && argv[i + 1]) {
            opts.repeatEach = Number.parseInt(argv[++i], 10);
        } else if (arg.startsWith('--env=')) {
            opts.env = arg.slice('--env='.length).toLowerCase();
        } else if (arg === '--env' && argv[i + 1]) {
            opts.env = argv[++i].toLowerCase();
        } else if (arg.startsWith('--target=')) {
            opts.target = arg.slice('--target='.length).toLowerCase();
        } else if (arg === '--target' && argv[i + 1]) {
            opts.target = argv[++i].toLowerCase();
        } else if (arg.startsWith('--tag=')) {
            opts.tags.push(...arg.slice('--tag='.length).split(',').filter(Boolean));
        } else if (arg === '--tag' && argv[i + 1]) {
            opts.tags.push(...argv[++i].split(',').filter(Boolean));
        } else if (arg.startsWith('--exclude=')) {
            opts.excludes.push(...arg.slice('--exclude='.length).split(',').filter(Boolean));
        } else if (arg === '--exclude' && argv[i + 1]) {
            opts.excludes.push(...argv[++i].split(',').filter(Boolean));
        } else if (arg.startsWith('--spec=')) {
            opts.spec = arg.slice('--spec='.length);
        } else if (arg === '--spec' && argv[i + 1]) {
            opts.spec = argv[++i];
        } else if (!arg.startsWith('-') && !opts.target && VALID_TARGETS.has(arg.toLowerCase())) {
            opts.target = arg.toLowerCase();
        } else {
            console.error(`[run:tests] Unknown argument "${arg}". Run with --help to see valid options.`);
            process.exit(1);
        }
    }

    return opts;
}

function inferTarget(opts) {
    if (opts.target) return opts.target;
    if (opts.spec) {
        if (opts.spec.includes('tests/e2e/')) return 'e2e';
        if (opts.spec.includes('tests/mobile/ds/')) return 'ds';
        if (opts.spec.includes('tests/mobile/dsb/')) return 'dsb';
        if (/tests\/web\/(?:ds|dsb)\/crm\//.test(opts.spec)) return 'crm';
        if (/tests\/web\/(?:ds|dsb)\/hr\//.test(opts.spec)) return 'hr';
        if (opts.spec.includes('tests/api/')) return 'api';
    }
    const normalized = opts.tags.map((t) => (t.startsWith('@') ? t : `@${t}`));
    if (normalized.includes('@e2e')) return 'e2e';
    if (normalized.some((t) => t.endsWith('_api'))) return 'api';
    if (normalized.some((t) => t === '@ds_crm' || t === '@dsb_crm')) return 'crm';
    if (normalized.some((t) => t === '@ds_hr' || t === '@dsb_hr')) return 'hr';
    if (normalized.includes('@ds')) return 'ds';
    if (normalized.includes('@dsb')) return 'dsb';
    return 'api';
}

function resolveDefaultEnv() {
    if (process.env.TEST_ENV) return process.env.TEST_ENV.toLowerCase();
    const baseEnv = path.join(root, '.env');
    if (fs.existsSync(baseEnv)) {
        const parsed = dotenv.parse(fs.readFileSync(baseEnv, 'utf8'));
        if (parsed.TEST_ENV) return parsed.TEST_ENV.toLowerCase();
    }
    return 'dev';
}

function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildIncludeRegex(tags) {
    if (tags.length === 0) return null;
    const normalized = tags.map((t) => (t.startsWith('@') ? t : `@${t}`));
    if (normalized.length === 1) {
        return `${escapeRegex(normalized[0])}(?![a-zA-Z0-9_])`;
    }
    return normalized.map((t) => `(?=.*${escapeRegex(t)}(?![a-zA-Z0-9_]))`).join('');
}

function buildExcludeRegex(excludes) {
    if (excludes.length === 0) return null;
    const normalized = excludes.map((t) => (t.startsWith('@') ? t : `@${t}`));
    return normalized.map((t) => `${escapeRegex(t)}(?![a-zA-Z0-9_])`).join('|');
}

function printHelp() {
    console.log(`
APPDS Unified Multi-Environment & Tag Test Runner

Usage:
  npm run run:tests -- [target] [--env=dev|staging|prod] [--tag=@tag1,@tag2] [--exclude=@tag] [--spec=path] [--cleanup]

Targets (auto-inferred from product tag or --spec if omitted):
  api | crm | hr | ds | dsb | e2e

Product / Layer Tags:
  Mobile:  @ds, @dsb
  Web:     @ds_crm, @ds_hr, @dsb_crm, @dsb_hr
  API:     @ds_api, @dsb_api, @ds_crm_api, @ds_hr_api, @dsb_crm_api, @dsb_hr_api

Suite / Type / Safety Tags:
  Level:   @smoke, @regression
  Type:    @positive, @negative, @boundary, @security
  Safety:  @prod_safe, @mutating
  Env:     @prod (required for --env=prod; tests without @prod never run on PROD)

Examples:
  npm run run:tests -- --env=dev --tag=@ds_crm_api,@smoke
  npm run run:tests -- --env=staging --tag=@ds_api,@boundary
  npm run run:tests -- --env=prod --tag=@ds_crm_api,@smoke
  npm run run:tests -- --env=dev --tag=@ds,@registration
  npm run run:tests -- --env=staging --spec=tests/api/ds/contractors/contractor-registration.positive.api.spec.ts
`);
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
    printHelp();
    process.exit(0);
}

const envName = opts.env || resolveDefaultEnv();
if (!VALID_ENVS.has(envName)) {
    console.error(`[run:tests] Invalid --env="${envName}". Expected one of: dev, staging, prod.`);
    process.exit(1);
}

const target = inferTarget(opts);
if (!VALID_TARGETS.has(target)) {
    console.error(`[run:tests] Invalid --target="${target}". Expected one of: api, crm, hr, ds, dsb, e2e.`);
    process.exit(1);
}

const envFilePath = path.join(root, `.env.${envName}`);
let parsedTargetEnv = {};
if (fs.existsSync(envFilePath)) {
    parsedTargetEnv = dotenv.parse(fs.readFileSync(envFilePath, 'utf8'));
} else if (!process.env.CI) {
    console.error(`[run:tests] Missing environment file: .env.${envName}`);
    console.error(`Create .env.${envName} based on .env.example before running tests against "${envName}".`);
    process.exit(1);
}

// PROD Safety Guard: on PROD, ONLY tests explicitly tagged @prod may run, and cleanup is enabled automatically
const tags = opts.tags.map((t) => (t.startsWith('@') ? t : `@${t}`));
const excludes = opts.excludes.map((t) => (t.startsWith('@') ? t : `@${t}`));

if (envName === 'prod') {
    if (excludes.includes('@prod')) {
        console.error('[run:tests] BLOCKED: Cannot exclude @prod when running against PROD.');
        process.exit(1);
    }
    if (!tags.includes('@prod')) {
        tags.push('@prod');
    }
    opts.cleanup = true;
}

if (opts.repeatEach !== null) {
    if (!Number.isInteger(opts.repeatEach) || opts.repeatEach < 1 || opts.repeatEach > 5) {
        console.error(`[run:tests] Invalid --repeat-each="${opts.repeatEach}". Expected integer between 1 and 5.`);
        process.exit(1);
    }
}

const isPlaywright = target === 'api' || target === 'crm' || target === 'hr';
const isDsbRun =
    target === 'dsb' ||
    tags.some((t) => t.startsWith('@dsb')) ||
    Boolean(opts.spec && (opts.spec.includes('dsb') || opts.spec.includes('billing')));
const displayApiUrl = isDsbRun
    ? parsedTargetEnv.DSB_ADMIN_API_URL || process.env.DSB_ADMIN_API_URL || parsedTargetEnv.ADMIN_API_URL
    : parsedTargetEnv.ADMIN_API_URL || process.env.ADMIN_API_URL;
const childEnv = {
    ...process.env,
    TEST_ENV: envName,
    ...(opts.cleanup ? { CLEANUP_AFTER_TEST: 'true' } : {}),
    ...(opts.allowProdMutations ? { ALLOW_PROD_MUTATIONS: 'true' } : {}),
    ...(envName === 'prod' && opts.cleanup ? { ALLOW_PROD_HARD_DELETE: 'true' } : {}),
};

console.log(
    `[run:tests] ENV=${envName} | TARGET=${target} | CLEANUP=${opts.cleanup || process.env.CLEANUP_AFTER_TEST === 'true'} | TAGS=${tags.join(',') || '(all)'} | EXCLUDE=${excludes.join(',') || '(none)'}` +
        `${opts.spec ? ` | SPEC=${opts.spec}` : ''}` +
        `${displayApiUrl ? ` | API=${displayApiUrl}` : ''}`
);

let cmd;
let args;

if (isPlaywright) {
    cmd = 'npx';
    args = ['playwright', 'test', '--config=./config/playwright.config.ts', `--project=${target}`];
    if (opts.spec) {
        args.push(opts.spec);
    }
    if (opts.repeatEach && opts.repeatEach > 1) {
        args.push(`--repeat-each=${opts.repeatEach}`);
    }
    const includeRe = buildIncludeRegex(tags);
    if (includeRe) {
        args.push('--grep', includeRe);
    }
    const excludeRe = buildExcludeRegex(excludes);
    if (excludeRe) {
        args.push('--grep-invert', excludeRe);
    }
} else {
    cmd = 'npx';
    const wdioConfig =
        target === 'e2e'
            ? './config/wdio.e2e.conf.ts'
            : target === 'ds'
              ? './config/wdio.ds.conf.ts'
              : './config/wdio.dsb.conf.ts';
    args = ['wdio', 'run', wdioConfig];
    if (opts.spec) {
        args.push('--spec', opts.spec);
    }
    // Combine positive + negative lookaheads into a single Mocha grep pattern
    const lookaheads = [];
    for (const t of tags) {
        lookaheads.push(`(?=.*${escapeRegex(t)}(?![a-zA-Z0-9_]))`);
    }
    for (const e of excludes) {
        lookaheads.push(`(?!.*${escapeRegex(e)}(?![a-zA-Z0-9_]))`);
    }
    if (lookaheads.length > 0) {
        args.push(`--mochaOpts.grep=^${lookaheads.join('')}`);
    }
}

const result = spawnSync(cmd, args, {
    cwd: root,
    env: childEnv,
    stdio: 'inherit',
});

// Automatically record test outcomes into rolling flake-rate history (best-effort, never alters exit code)
spawnSync('node', [path.join(root, 'scripts/flake-tracker.mjs'), 'record'], {
    cwd: root,
    stdio: 'inherit',
});

process.exit(result.status ?? 1);
