#!/usr/bin/env node
/**
 * APPDS Spec Scaffolder (`npm run scaffold:spec`).
 *
 * Deterministic "blueprint" node (Stripe-Minions style): generates a policy-compliant feature skeleton so the
 * authoring agent only fills in scenario logic. Every generated test starts RED on purpose (`SCAFFOLD_TODO`
 * assertion) so a stub can never be mistaken for a finished test (TDD).
 *
 * Usage:
 *   node scripts/scaffold-spec.mjs --layer=api|web|mobile --project=ds|dsb --feature=<kebab-name> --issue=<redmine-id>
 *        [--prefix=<ID-prefix>] [--area=crm|hr] [--root=<out-dir>] [--dry-run]
 *
 * Generates: positive + negative specs (separate files), `support/` module, feature `README.md`.
 * Afterwards run: npm run registry:sync && npm run wiki:sync
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const args = Object.fromEntries(
    process.argv
        .slice(2)
        .filter((a) => a.startsWith('--'))
        .map((a) => {
            const [k, v] = a.slice(2).split('=');
            return [k, v ?? 'true'];
        })
);

function fail(msg) {
    console.error(`[scaffold:spec] ${msg}`);
    process.exit(1);
}

const layer = args.layer;
const project = args.project;
const feature = args.feature;
const issue = args.issue;
const area = args.area || 'crm';
const dryRun = args['dry-run'] === 'true';
const outRoot = path.resolve(args.root || process.cwd());

if (!['api', 'web', 'mobile'].includes(layer)) fail('--layer must be api | web | mobile');
if (!['ds', 'dsb'].includes(project)) fail('--project must be ds | dsb');
if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(feature || '')) fail('--feature must be kebab-case, e.g. promo-campaigns');
if (!/^\d{3,6}$/.test(issue || '')) fail('--issue must be a Redmine issue number, e.g. 23700');
if (!['crm', 'hr'].includes(area)) fail('--area must be crm | hr');

const PROJ = project.toUpperCase();
const prefix = (args.prefix || feature.split('-')[0]).toUpperCase().replace(/[^A-Z0-9]/g, '');
if (!prefix) fail('--prefix resolved to empty; pass --prefix=ALNUM');
const title = feature
    .split('-')
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
const issueUrl = `https://redmine.eco-n-tech.co.uk/issues/${issue}`;

const idPrefix =
    layer === 'api'
        ? `${PROJ}-${prefix}`
        : layer === 'web'
          ? `${area === 'crm' ? 'CRM' : 'HR'}-${prefix}`
          : `${PROJ}-${prefix}`;
const posId = `[${idPrefix}-001]`;
const negId = `[${idPrefix}-002]`;

const layerTag = layer === 'api' ? `@${project}_${area}_api` : layer === 'web' ? `@${project}_${area}` : `@${project}`;

let baseDir;
let posName;
let negName;
let supportName;
if (layer === 'api') {
    baseDir = path.join('tests', 'api', project, feature);
    posName = `${feature}.positive.api.spec.ts`;
    negName = `${feature}.negative.api.spec.ts`;
    supportName = `${feature}.api.support.ts`;
} else if (layer === 'web') {
    baseDir = path.join('tests', 'web', project, area, 'specs', feature);
    posName = `${feature}.positive.web.spec.ts`;
    negName = `${feature}.negative.web.spec.ts`;
    supportName = `${feature}.web.support.ts`;
} else {
    baseDir = path.join('tests', 'mobile', project, 'specs', feature);
    posName = `${feature}.positive.spec.ts`;
    negName = `${feature}.negative.spec.ts`;
    supportName = `${feature}.support.ts`;
}
const relDir = baseDir.split(path.sep).join('/');
const aliasBase = `@tests/${relDir.replace(/^tests\//, '')}/support/${supportName.replace(/\.ts$/, '.js')}`;

const todo = (what) => `expect(false, 'SCAFFOLD_TODO: ${what}').toBe(true);`;
const mobileTodo = (what) => `expect(false).toBe(true); // SCAFFOLD_TODO: ${what}`;

function playwrightSpec(kind) {
    const isPos = kind === 'positive';
    const tags = isPos
        ? [
              [layerTag, 'Product/Layer'],
              ['@mutating', 'Safety — switch to @prod_safe ONLY if the test is strictly read-only'],
              ['@regression', 'Level'],
              ['@positive', 'Type'],
          ]
        : [
              [layerTag, 'Product/Layer'],
              [
                  '@mutating',
                  'Safety — negative probes with real IDs/payloads mutate; use @prod_safe only for nil/malformed IDs',
              ],
              ['@regression', 'Level'],
              ['@negative', 'Type'],
              ['@security', 'Type — remove if not a security probe'],
          ];
    const layerWord = layer === 'api' ? 'API' : 'Web UI';
    return `import { expect, test } from '@playwright/test';
import { cleanup, getContext } from '${aliasBase}';

test.describe(
    '${PROJ} ${title} ${layerWord} (${isPos ? 'Positive' : 'Negative'}) — ${issueUrl}',
    {
        tag: [
${tags.map(([t, c]) => `            '${t}', // ${c}`).join('\n')}
        ],
    },
    () => {
        test.afterEach(async () => {
            await cleanup.runAll();
        });

        test('${isPos ? posId : negId} ${isPos ? 'TODO describe the exact positive business outcome' : 'TODO describe the exact negative outcome (exact status + error keys)'}', async () => {
            const ctx = getContext();
            expect(ctx.baseUrl.length, 'baseUrl must be configured for this env').toBeGreaterThan(0);
            // 1) Stage B: seed via typed shared/api clients and register teardown in \`cleanup\`.
            // 2) Stage C: act, then assert exact status + Zod schema + business values (never status-only).
            ${todo(isPos ? 'replace with real positive assertions' : 'replace with real negative assertions (pin ONE exact status code)')}
        });
    }
);
`;
}

function playwrightSupport() {
    const isApi = layer === 'api';
    const envKey = isApi
        ? project === 'dsb'
            ? 'DSB_ADMIN_API_URL'
            : 'ADMIN_API_URL'
        : area === 'hr'
          ? project === 'dsb'
              ? 'DSB_BUSINESS_WEB_URL'
              : 'BUSINESS_WEB_URL'
          : 'CRM_WEB_URL';
    return `import { getEnv } from '@config/env.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';

export interface ${title.replace(/ /g, '')}Context {
    baseUrl: string;
}

export function getContext(): ${title.replace(/ /g, '')}Context {
    const env = getEnv();
    const baseUrl = String(env.${envKey} ?? '').replace(/\\/$/, '');
    if (!baseUrl) {
        throw new Error(\`Missing ${envKey} for TEST_ENV=\${env.TEST_ENV}\`);
    }
    return { baseUrl };
}

export const cleanup = new CleanupRegistry();
`;
}

function mobileSpec(kind) {
    const isPos = kind === 'positive';
    const baseline = project === 'ds' ? `await ensureGuestBaseline(requireBundleId());` : `await ensureLoggedIn();`;
    const supportImports = project === 'ds' ? 'cleanup, requireBundleId' : 'cleanup';
    const baselineImport =
        project === 'ds'
            ? `import { ensureGuestBaseline } from '@shared/helpers/dsAppBaseline.js';`
            : `import { ensureLoggedIn } from '@shared/helpers/dsbBadgeCaseContext.js';`;
    return `import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
${baselineImport}
import { ${supportImports} } from '${aliasBase}';

describe('${project === 'ds' ? 'До Справи (DS)' : 'До Справи Бізнес (DSB)'} — ${title} (${isPos ? 'Positive' : 'Negative'}) ${layerTag} @regression ${isPos ? '@positive' : '@negative'} @mutating — ${issueUrl}', () => {
    beforeEach(async () => {
        // Idempotent auth precondition (never rely on before() under appium:noReset: true).
        ${baseline}
    });

    afterEach(async () => {
        await cleanup.runAll();
    });

    it('${isPos ? posId : negId} TODO describe the exact ${isPos ? 'positive' : 'negative'} outcome', async function () {
        this.timeout(120_000);
        await allure.addFeature('${title}');
        // Never guess locators: capture live screens with \`npm run dump:${project} -- <screen>\`.
        // Seed/verify backend via shared/api clients + pollUntil(); never driver.pause().
        ${mobileTodo('replace with real assertions through Screen Objects')}
    });
});
`;
}

function mobileSupport() {
    const bundleKey = project === 'ds' ? 'DS_BUNDLE_ID' : 'DSB_BUNDLE_ID';
    return `import { requireMobileEnv } from '@config/env.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';

export const cleanup = new CleanupRegistry();

export function requireBundleId(): string {
    const bundleId = requireMobileEnv().${bundleKey};
    if (!bundleId) {
        throw new Error('Missing ${bundleKey} in .env / .env.<env>');
    }
    return bundleId;
}
`;
}

const runPrefix =
    layer === 'mobile'
        ? `npm run run:tests -- --env=dev --spec=${relDir}`
        : `npm run run:tests -- ${layer === 'api' ? 'api' : 'web'} --env=dev --spec=${relDir}`;

const readme = `# ${PROJ} ${title} ${layer === 'api' ? 'API' : layer === 'web' ? 'Web' : 'Mobile'} Tests (\`#${issue}\`)

> **Source of Truth:** Redmine [#${issue}](${issueUrl}). TODO: one-line scope.

## Run Commands

| Scenario / Suite | Command |
| :--------------- | :------ |
| All ${title} tests (dev) | \`${runPrefix}\` |
| Positive (\`${idPrefix}-001\`) | \`${runPrefix}/${posName}\` |
| Negative (\`${idPrefix}-002\`) | \`${runPrefix}/${negName}\` |

## Coverage Summary

- **\`${posName}\`**: \`${posId}\` TODO.
- **\`${negName}\`**: \`${negId}\` TODO.
`;

const files = [];
if (layer === 'mobile') {
    files.push(
        [posName, mobileSpec('positive')],
        [negName, mobileSpec('negative')],
        [`support/${supportName}`, mobileSupport()]
    );
} else {
    files.push(
        [posName, playwrightSpec('positive')],
        [negName, playwrightSpec('negative')],
        [`support/${supportName}`, playwrightSupport()]
    );
}
files.push(['README.md', readme]);

for (const [name] of files) {
    const target = path.join(outRoot, baseDir, name);
    if (fs.existsSync(target)) fail(`Refusing to overwrite existing file: ${path.relative(outRoot, target)}`);
}

for (const [name, content] of files) {
    const target = path.join(outRoot, baseDir, name);
    if (dryRun) {
        console.log(`[dry-run] would create ${path.relative(outRoot, target)}`);
        continue;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, 'utf8');
    console.log(`created ${path.relative(outRoot, target)}`);
}

console.log(
    `\nNext: fill scenarios (tests start RED via SCAFFOLD_TODO), then \`npm run done -- --spec=${relDir}\`.\nDo NOT keep the "TODO"/SCAFFOLD_TODO markers — \`npm run audit:tests\` rejects them.`
);
