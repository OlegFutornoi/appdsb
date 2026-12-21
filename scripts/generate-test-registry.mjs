import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const checkMode = process.argv.includes('--check');
const inspectFileArg = process.argv.find((arg) => arg.startsWith('--inspect-file='));

const PRODUCT_TAGS = new Set([
    '@ds',
    '@dsb',
    '@e2e',
    '@ds_crm',
    '@ds_hr',
    '@dsb_crm',
    '@dsb_hr',
    '@ds_api',
    '@dsb_api',
    '@ds_crm_api',
    '@ds_hr_api',
    '@dsb_crm_api',
    '@dsb_hr_api',
]);
const LEVEL_TAGS = new Set(['@smoke', '@regression']);
const TYPE_TAGS = new Set(['@positive', '@negative', '@boundary', '@security', '@known_bug']);
const SAFETY_TAGS = new Set(['@prod_safe', '@mutating']);
const ENV_TAGS = new Set(['@prod']);
const FEATURE_TAGS = new Set(['@auth', '@registration', '@orders', '@profile', '@launch']);
const ALLOWED_TAGS = new Set([
    ...PRODUCT_TAGS,
    ...LEVEL_TAGS,
    ...TYPE_TAGS,
    ...SAFETY_TAGS,
    ...ENV_TAGS,
    ...FEATURE_TAGS,
]);

const SPEC_ROOTS = [
    { dir: 'tests/mobile/ds/specs', domain: 'DS', runner: 'wdio-ios' },
    { dir: 'tests/mobile/dsb/specs', domain: 'DSB', runner: 'wdio-ios' },
    { dir: 'tests/e2e/ds', domain: 'DS E2E', runner: 'wdio-e2e' },
    { dir: 'tests/e2e/dsb', domain: 'DSB E2E', runner: 'wdio-e2e' },
    { dir: 'tests/api/ds', domain: 'DS API', runner: 'playwright-api' },
    { dir: 'tests/api/dsb', domain: 'DSB API', runner: 'playwright-api' },
    { dir: 'tests/api/infra', domain: 'Infra', runner: 'playwright-api', fixedFeature: 'infra' },
    { dir: 'tests/web/ds/crm/specs', domain: 'DS CRM Web', runner: 'playwright-crm' },
    { dir: 'tests/web/ds/hr/specs', domain: 'DS HR Web', runner: 'playwright-hr' },
    { dir: 'tests/web/dsb/crm/specs', domain: 'DSB CRM Web', runner: 'playwright-crm' },
    { dir: 'tests/web/dsb/hr/specs', domain: 'DSB HR Web', runner: 'playwright-hr' },
];

function walkSpecFiles(dirPath) {
    if (!fs.existsSync(dirPath)) return [];
    const results = [];
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
        const full = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
            results.push(...walkSpecFiles(full));
        } else if (entry.isFile() && entry.name.endsWith('.spec.ts')) {
            results.push(full);
        }
    }
    return results.sort();
}

function extractTags(text) {
    const matches = text.match(/@[a-zA-Z0-9_-]+/g) || [];
    return [...new Set(matches)];
}

function parseSpecFile(absPath, specRoot) {
    const relFromRoot = path.relative(root, absPath).split(path.sep).join('/');
    const relFromSpecs = path.relative(path.join(root, specRoot.dir), absPath).split(path.sep).join('/');
    const segments = relFromSpecs.split('/');
    const violations = [];

    if (!specRoot.fixedFeature && segments.length < 2) {
        violations.push(
            `Spec file must be placed inside a feature subfolder (e.g. ${specRoot.dir}/<feature>/...): ${relFromRoot}`
        );
    }

    const feature = specRoot.fixedFeature ?? (segments.length >= 2 ? segments[0] : 'root');
    const domain = specRoot.domain;

    const content = fs.readFileSync(absPath, 'utf8');
    const lines = content.split('\n');

    let currentSuite = '';
    let currentSuiteTags = [];
    const cases = [];

    const describeRe = /(?:test\.)?describe\(\s*(['"`])(.+?)\1/;
    const describeOpenRe = /(?:test\.)?describe\(\s*$/;
    const stringLineRe = /^\s*(['"`])(.+?)\1/;
    const testRe = /^\s*(?:it|test)\(\s*(['"`])(.+?)\1/;
    const testOpenRe = /^\s*(?:it|test)\(\s*$/;
    const tagOptionRe = /tag\s*:\s*(\[[\s\S]*?\]|['"`][^'"`]*['"`])/;
    const severityRe = /addSeverity\(\s*(['"`])(.+?)\1\s*\)/;
    const idRe = /^\[([A-Z0-9]+-[A-Z0-9]+-\d{3,})\]\s*(.*)$/;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        const dMatch = line.match(describeRe);
        if (dMatch || describeOpenRe.test(line)) {
            let suiteLineIdx = i;
            if (dMatch) {
                currentSuite = dMatch[2].trim();
            } else if (i + 1 < lines.length) {
                const nextMatch = lines[i + 1].match(stringLineRe);
                if (nextMatch) {
                    currentSuite = nextMatch[2].trim();
                    suiteLineIdx = i + 1;
                } else if (lines[i + 1].trim() === '[' && i + 2 < lines.length) {
                    const arrTitleMatch = lines[i + 2].match(stringLineRe);
                    if (arrTitleMatch) {
                        currentSuite = arrTitleMatch[2].trim();
                        suiteLineIdx = i + 2;
                    }
                }
            }
            const suiteTagBlock = lines
                .slice(i, Math.min(lines.length, suiteLineIdx + 16))
                .join('\n')
                .split('=>')[0];
            currentSuiteTags = extractTags(`${currentSuite}\n${suiteTagBlock}`);
            continue;
        }

        const tMatch = line.match(testRe);
        let rawTitle = null;
        let titleLineIdx = i;
        if (tMatch) {
            rawTitle = tMatch[2].trim();
        } else if (testOpenRe.test(line) && i + 1 < lines.length) {
            const nextMatch = lines[i + 1].match(stringLineRe);
            if (nextMatch) {
                rawTitle = nextMatch[2].trim();
                titleLineIdx = i + 1;
            }
        }
        if (rawTitle !== null) {
            const headerBlock = lines
                .slice(i, Math.min(lines.length, titleLineIdx + 8))
                .join('\n')
                .split('=>')[0];
            const tagOptMatch = headerBlock.match(tagOptionRe);
            const optionTags = tagOptMatch ? extractTags(tagOptMatch[1]) : [];
            const idMatch = rawTitle.match(idRe);
            const id = idMatch ? idMatch[1] : null;
            const cleanTitle = (idMatch ? idMatch[2] : rawTitle).replace(/@[a-zA-Z0-9_-]+/g, '').trim();
            const tags = [...new Set([...currentSuiteTags, ...optionTags, ...extractTags(rawTitle)])];

            // Look ahead a few lines for allure.addSeverity(...)
            let severity = 'normal';
            for (let j = titleLineIdx + 1; j < Math.min(titleLineIdx + 8, lines.length); j++) {
                const sMatch = lines[j].match(severityRe);
                if (sMatch) {
                    severity = sMatch[2];
                    break;
                }
            }

            if (!id) {
                violations.push(
                    `Missing Test Case ID (expected "[PREFIX-FEATURE-001] ...") at ${relFromRoot}:${i + 1}`
                );
            }

            // Validate strict Tag Taxonomy
            for (const tag of tags) {
                if (!ALLOWED_TAGS.has(tag)) {
                    violations.push(`Unknown tag "${tag}" at ${relFromRoot}:${i + 1}`);
                }
            }
            if (!tags.some((t) => PRODUCT_TAGS.has(t))) {
                violations.push(
                    `Missing product/layer tag (e.g. @ds, @dsb, @ds_api, @ds_crm_api, @ds_crm, @ds_hr) at ${relFromRoot}:${i + 1}`
                );
            }
            if (!tags.some((t) => LEVEL_TAGS.has(t))) {
                violations.push(`Missing suite level tag (@smoke or @regression) at ${relFromRoot}:${i + 1}`);
            }
            if (!tags.some((t) => SAFETY_TAGS.has(t))) {
                violations.push(`Missing env safety tag (@prod_safe or @mutating) at ${relFromRoot}:${i + 1}`);
            }

            cases.push({
                id: id || 'MISSING_ID',
                domain,
                runner: specRoot.runner,
                feature,
                suite: currentSuite.replace(/@[a-zA-Z0-9_-]+/g, '').trim(),
                title: cleanTitle,
                tags,
                severity,
                file: relFromRoot,
                line: i + 1,
            });
        }
    }

    return { cases, violations };
}

const allCases = [];
const allViolations = [];

if (inspectFileArg) {
    const targetPath = path.resolve(root, inspectFileArg.slice('--inspect-file='.length));
    const result = parseSpecFile(targetPath, {
        dir: path.dirname(path.relative(root, targetPath)),
        domain: 'Infra',
        runner: 'playwright-api',
        fixedFeature: 'inspect',
    });
    console.log(JSON.stringify(result));
    process.exit(result.violations.length > 0 ? 1 : 0);
}

// Enforce strict project separation under tests/api/, tests/e2e/, and shared/api/
const PROJECT_ROOT_GUARDS = [
    { dir: 'tests/api', allowedDirs: new Set(['ds', 'dsb', 'infra']), allowedFiles: new Set() },
    { dir: 'tests/e2e', allowedDirs: new Set(['ds', 'dsb']), allowedFiles: new Set() },
    {
        dir: 'shared/api',
        allowedDirs: new Set(['ds', 'dsb', 'common']),
        allowedFiles: new Set(['httpClient.ts', 'authManager.ts']),
    },
];
for (const guard of PROJECT_ROOT_GUARDS) {
    const absDir = path.join(root, guard.dir);
    if (!fs.existsSync(absDir)) continue;
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        const okDir = entry.isDirectory() && guard.allowedDirs.has(entry.name);
        const okFile = entry.isFile() && guard.allowedFiles.has(entry.name);
        if (!okDir && !okFile) {
            allViolations.push(
                `Unexpected entry "${guard.dir}/${entry.name}" — separate by project (${[...guard.allowedDirs].map((d) => `${guard.dir}/${d}/`).join(', ')})`
            );
        }
    }
}

for (const specRoot of SPEC_ROOTS) {
    const files = walkSpecFiles(path.join(root, specRoot.dir));
    for (const file of files) {
        const { cases, violations } = parseSpecFile(file, specRoot);
        allCases.push(...cases);
        allViolations.push(...violations);
    }
}

// Check duplicate IDs
const seenIds = new Map();
for (const tc of allCases) {
    if (tc.id === 'MISSING_ID') continue;
    if (seenIds.has(tc.id)) {
        allViolations.push(`Duplicate Test Case ID "${tc.id}" in ${seenIds.get(tc.id)} and ${tc.file}:${tc.line}`);
    } else {
        seenIds.set(tc.id, `${tc.file}:${tc.line}`);
    }
}

allCases.sort((a, b) => a.id.localeCompare(b.id));

const byDomain = {};
const byTag = {};
for (const tc of allCases) {
    byDomain[tc.domain] = (byDomain[tc.domain] || 0) + 1;
    for (const tag of tc.tags) {
        byTag[tag] = (byTag[tag] || 0) + 1;
    }
}

const registryJson = {
    schemaVersion: 1,
    summary: {
        totalTests: allCases.length,
        byDomain,
        byTag,
    },
    tests: allCases,
};

const mdLines = [
    '# APPDS — Test Registry',
    '',
    '> Auto-generated from `tests/{mobile,web,api}`. Do not edit manually — run `npm run registry:sync`.',
    '',
    '## Summary',
    '',
    `- **Total tests:** ${allCases.length}`,
    `- **By domain:** ${
        Object.entries(byDomain)
            .map(([k, v]) => `${k}: ${v}`)
            .join(' | ') || 'none'
    }`,
    `- **By tag:** ${
        Object.entries(byTag)
            .map(([k, v]) => `\`${k}\`: ${v}`)
            .join(' | ') || 'none'
    }`,
    '',
];

const domainsOrder = ['DS', 'DSB', 'E2E', 'API', 'CRM Web', 'HR Web'];
for (const domain of domainsOrder) {
    const group = allCases.filter((c) => c.domain === domain);
    if (group.length === 0) continue;
    mdLines.push(
        `## ${domain} (${group.length})`,
        '',
        '| ID | Feature | Test Case | Tags | Severity | Spec |',
        '| --- | --- | --- | --- | --- | --- |'
    );
    for (const tc of group) {
        const tagStr = tc.tags.map((t) => `\`${t}\``).join(' ');
        const specLink = `[\`${tc.file}:${tc.line}\`](../${tc.file}#L${tc.line})`;
        mdLines.push(`| \`${tc.id}\` | \`${tc.feature}\` | ${tc.title} | ${tagStr} | ${tc.severity} | ${specLink} |`);
    }
    mdLines.push('');
}

const prodCases = allCases.filter((c) => c.tags.includes('@prod'));
const prodSafeCases = prodCases.filter((c) => c.tags.includes('@prod_safe'));
const prodMutatingCases = prodCases.filter((c) => c.tags.includes('@mutating'));

const prodMdLines = [
    '# APPDS — PROD Test Registry (`@prod`)',
    '',
    '> Auto-generated from `tests/{mobile,web,api,e2e}` (all tests tagged `@prod`). Do not edit manually — run `npm run registry:sync`.',
    '',
    '## Summary',
    '',
    `- **Total \`@prod\` tests:** ${prodCases.length} / ${allCases.length}`,
    `- **Read-only (\`@prod_safe\`):** ${prodSafeCases.length}`,
    `- **Mutating with company-scoped hard-delete (\`@mutating\`):** ${prodMutatingCases.length}`,
    '',
    '### Run Commands',
    '',
    '| Mode | Command |',
    '| :--- | :--- |',
    '| All `@prod` API regression (auto hard-delete) | `npm run run:tests -- api --env=prod --tag=@prod,@regression` |',
    '| Read-only `@prod_safe` API only (0 DB writes) | `npm run run:tests -- api --env=prod --tag=@prod,@prod_safe` |',
    '| Positive `@prod` API regression only | `npm run run:tests -- api --env=prod --tag=@prod,@regression,@positive` |',
    '| CRM Web `@prod` suite | `npm run run:tests -- crm --env=prod --tag=@prod,@regression` |',
    '',
];

for (const [sectionTitle, group] of [
    [`Read-Only (\`@prod_safe\`) — ${prodSafeCases.length}`, prodSafeCases],
    [`Mutating with Hard-Delete (\`@mutating\`) — ${prodMutatingCases.length}`, prodMutatingCases],
]) {
    if (group.length === 0) continue;
    prodMdLines.push(
        `## ${sectionTitle}`,
        '',
        '| ID | Domain | Feature | What It Tests | Tags | Spec |',
        '| --- | --- | --- | --- | --- | --- |'
    );
    for (const tc of group) {
        const tagStr = tc.tags.map((t) => `\`${t}\``).join(' ');
        const specLink = `[\`${tc.file}:${tc.line}\`](../${tc.file}#L${tc.line})`;
        prodMdLines.push(`| \`${tc.id}\` | ${tc.domain} | \`${tc.feature}\` | ${tc.title} | ${tagStr} | ${specLink} |`);
    }
    prodMdLines.push('');
}

const jsonPath = path.join(root, 'docs', 'test-registry.json');
const mdPath = path.join(root, 'docs', 'test-registry.md');
const prodMdPath = path.join(root, 'docs', 'prod-test-registry.md');
const nextJson = `${JSON.stringify(registryJson, null, 4)}\n`;
const nextMd = `${mdLines.join('\n')}\n`;
const nextProdMd = `${prodMdLines.join('\n')}\n`;

if (allViolations.length > 0) {
    console.error('Test Registry validation failed:');
    for (const v of allViolations) {
        console.error(`  - ${v}`);
    }
    process.exit(1);
}

if (checkMode) {
    const curJson = fs.existsSync(jsonPath) ? fs.readFileSync(jsonPath, 'utf8') : '';
    const curMd = fs.existsSync(mdPath) ? fs.readFileSync(mdPath, 'utf8') : '';
    const curProdMd = fs.existsSync(prodMdPath) ? fs.readFileSync(prodMdPath, 'utf8') : '';
    if (curJson !== nextJson || curMd !== nextMd || curProdMd !== nextProdMd) {
        console.error(
            'Test Registry is out of date. Run `npm run registry:sync` to update docs/test-registry.{json,md} and docs/prod-test-registry.md.'
        );
        process.exit(1);
    }
    console.log(
        `[registry:check] OK — ${allCases.length} tests (${prodCases.length} @prod) verified, zero violations.`
    );
    process.exit(0);
}

fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
fs.writeFileSync(jsonPath, nextJson, 'utf8');
fs.writeFileSync(mdPath, nextMd, 'utf8');
fs.writeFileSync(prodMdPath, nextProdMd, 'utf8');
console.log(
    `[registry:sync] Generated docs/test-registry.json, docs/test-registry.md (${allCases.length} tests), and docs/prod-test-registry.md (${prodCases.length} @prod tests).`
);
