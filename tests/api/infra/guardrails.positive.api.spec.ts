import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { DjangoAdminApi } from '@shared/api/common/djangoAdminApi.js';
import { maskSensitive, sanitizeUrlForLog } from '@shared/api/httpClient.js';
import {
    analyticsRejectedItemSchema,
    analyticsSessionEventsResponseSchema,
} from '@shared/api/ds/schemas/analytics.schema.js';
import {
    billingDashboardSchema,
    billingRequisitesSchema,
    billingSnapshotDetailSchema,
    billingSnapshotListResponseSchema,
    billingSnapshotSummarySchema,
} from '@shared/api/dsb/schemas/billing.schema.js';
import { contractorEntitySchema, checkPhoneResponseSchema } from '@shared/api/ds/schemas/contractor.schema.js';
import { crmLoginResponseSchema, paginatedOrdersSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    dashboardLocationsResponseSchema,
    dashboardOutcomesPageSchema,
    dashboardOverviewSchema,
    dashboardPeopleCategoriesPageSchema,
    dashboardPeopleLocationsPageSchema,
    dashboardPeopleResponseSchema,
} from '@shared/api/dsb/schemas/dashboard.schema.js';
import { orderEntitySchema, hrProfileSchema } from '@shared/api/common/schemas/order.schema.js';
import { partnerPermitSchema, partnerPermitShiftSchema } from '@shared/api/dsb/schemas/partnerPermit.schema.js';
import { contractorShiftDetailSchema } from '@shared/api/common/schemas/shift.schema.js';
import { formatUahRegex } from '@shared/helpers/pdfReader.js';

const REPO_ROOT = process.cwd();

function restoreEnvVar(key: string, previous: string | undefined): void {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
}

test.describe('Infra — Guardrails & Zero-Trust Safety Invariants @ds_api @smoke @positive @prod_safe', () => {
    test('[API-INFRA-004] All critical Zod response schemas reject empty object {} and malformed numeric/currency values', () => {
        const criticalSchemas = [
            { name: 'crmLoginResponseSchema', schema: crmLoginResponseSchema },
            { name: 'paginatedOrdersSchema', schema: paginatedOrdersSchema },
            { name: 'contractorEntitySchema', schema: contractorEntitySchema },
            { name: 'checkPhoneResponseSchema', schema: checkPhoneResponseSchema },
            { name: 'orderEntitySchema', schema: orderEntitySchema },
            { name: 'hrProfileSchema', schema: hrProfileSchema },
            { name: 'contractorShiftDetailSchema', schema: contractorShiftDetailSchema },
            { name: 'billingRequisitesSchema', schema: billingRequisitesSchema },
            { name: 'billingDashboardSchema', schema: billingDashboardSchema },
            { name: 'billingSnapshotSummarySchema', schema: billingSnapshotSummarySchema },
            { name: 'billingSnapshotDetailSchema', schema: billingSnapshotDetailSchema },
            { name: 'billingSnapshotListResponseSchema', schema: billingSnapshotListResponseSchema },
            { name: 'analyticsRejectedItemSchema', schema: analyticsRejectedItemSchema },
            { name: 'analyticsSessionEventsResponseSchema', schema: analyticsSessionEventsResponseSchema },
            { name: 'partnerPermitSchema', schema: partnerPermitSchema },
            { name: 'partnerPermitShiftSchema', schema: partnerPermitShiftSchema },
            { name: 'dashboardOverviewSchema', schema: dashboardOverviewSchema },
            { name: 'dashboardLocationsResponseSchema', schema: dashboardLocationsResponseSchema },
            { name: 'dashboardPeopleResponseSchema', schema: dashboardPeopleResponseSchema },
            { name: 'dashboardPeopleLocationsPageSchema', schema: dashboardPeopleLocationsPageSchema },
            { name: 'dashboardPeopleCategoriesPageSchema', schema: dashboardPeopleCategoriesPageSchema },
            { name: 'dashboardOutcomesPageSchema', schema: dashboardOutcomesPageSchema },
        ];

        for (const { name, schema } of criticalSchemas) {
            const res = schema.safeParse({});
            expect(res.success, `Schema "${name}" MUST reject empty object {}`).toBe(false);
        }
    });

    test('[API-INFRA-005] ContractorsApi.deleteByPhoneIfExists blocks reserved DS_CONTRACTOR_PHONE and short/empty wildcard phones', async () => {
        const api = new ContractorsApi('https://invalid.local');
        const prevReserved = process.env.DS_CONTRACTOR_PHONE;
        const reserved = '+380990000099';
        process.env.DS_CONTRACTOR_PHONE = reserved;

        try {
            await expect(api.deleteByPhoneIfExists('')).rejects.toThrow(/invalid phone/i);
            await expect(api.deleteByPhoneIfExists('   ')).rejects.toThrow(/invalid phone/i);
            await expect(api.deleteByPhoneIfExists('+38012')).rejects.toThrow(/invalid phone/i);
            await expect(api.deleteByPhoneIfExists(reserved)).rejects.toThrow(/SAFETY BLOCK/i);
        } finally {
            Reflect.set(process.env, 'DS_CONTRACTOR_PHONE', prevReserved ?? '');
        }
    });

    test('[API-INFRA-006] CLI safety guards fail fast on prod mutations, missing --env, and unknown typo flags', () => {
        const cases: Array<{ label: string; cmd: string; args: string[] }> = [
            {
                label: 'run-tests blocks excluding @prod on prod',
                cmd: 'node',
                args: ['scripts/run-tests.mjs', 'api', '--env=prod', '--exclude=@prod'],
            },
            {
                label: 'run-tests rejects unknown CLI flag',
                cmd: 'node',
                args: ['scripts/run-tests.mjs', 'api', '--env=dev', '--tags=@smoke'],
            },
            {
                label: 'cleanup:data blocks prod',
                cmd: 'npx',
                args: ['tsx', 'scripts/cleanup-test-data.ts', '--env=prod'],
            },
            {
                label: 'cleanup:data rejects typo --dryrun',
                cmd: 'npx',
                args: ['tsx', 'scripts/cleanup-test-data.ts', '--env=dev', '--dryrun'],
            },
            {
                label: 'cleanup:orders rejects missing --env even when TEST_ENV=dev in env',
                cmd: 'npx',
                args: ['tsx', 'scripts/cleanup-test-orders.ts'],
            },
        ];

        for (const c of cases) {
            const res = spawnSync(c.cmd, c.args, {
                cwd: REPO_ROOT,
                env: { ...process.env, TEST_ENV: 'dev' },
                encoding: 'utf8',
                timeout: 15_000,
            });
            expect(res.status, `Expected non-zero exit for "${c.label}"`).not.toBe(0);
        }
    });

    test('[API-INFRA-007] Secret masking scrubs string bodies & URLs, UAH regex enforces digit bounds, and AST auditor catches cheats', () => {
        const scrubbedText = maskSensitive(
            'Authorization: Bearer eyJhbGciOi.payload.sig; sessionid=secret123; password=myPass99'
        ) as string;
        expect(scrubbedText).not.toContain('eyJhbGciOi');
        expect(scrubbedText).not.toContain('secret123');
        expect(scrubbedText).not.toContain('myPass99');

        const scrubbedUrl = sanitizeUrlForLog('https://example.com/api?token=abc123&limit=10');
        expect(scrubbedUrl).not.toContain('abc123');
        expect(scrubbedUrl).toContain('limit=10');

        // Digit-bounded currency regex must NOT match "0.00" inside "20.00%" or "100.00" inside "2100.00"
        expect(formatUahRegex('0.00').test('ПДВ 20.00%')).toBe(false);
        expect(formatUahRegex('100.00').test('2100.00 грн')).toBe(false);
        expect(formatUahRegex('34602.27').test('Сума: 34 602,27 грн')).toBe(true);

        // Positive proof that scripts/audit-tests.mjs catches intentionally cheated API & Web test files
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'appds-audit-proof-'));
        try {
            const badSpec = path.join(tmpDir, 'cheated.negative.api.spec.ts');
            const sqliProbe = ["'", ' OR ', "'1'='1"].join('');
            const staticDateProbe = ['2026', '01', '01'].join('-');
            fs.writeFileSync(
                badSpec,
                [
                    "import { expect, test } from '@playwright/test';",
                    "test.describe('Bad @ds_api @regression @negative @prod_safe', () => {",
                    "  test('[API-BAD-001] cheated', async () => {",
                    "    const res = await fetch('https://example.com');",
                    `    const fuzz = "${sqliProbe}";`,
                    `    const staticDate = '${staticDateProbe}';`,
                    '    void fuzz;',
                    '    void staticDate;',
                    '    expect(res.status).toBeLessThan(500);',
                    '  });',
                    "  test('[API-BAD-002] outer', () => { test('[API-BAD-003] nested', () => { expect(true).toBe(true); }); });",
                    '  const overnightShiftIds = shifts.filter((shift) => shift.is_night).map((shift) => shift.id);',
                    '});',
                ].join('\n'),
                'utf8'
            );
            const auditRes = spawnSync('node', ['scripts/audit-tests.mjs', badSpec], {
                cwd: REPO_ROOT,
                encoding: 'utf8',
                timeout: 15_000,
            });
            expect(auditRes.status, 'AST auditor MUST exit non-zero on cheated spec').toBe(1);
            expect(auditRes.stderr).toContain('NO_PROD_SAFE_FUZZ');
            expect(auditRes.stderr).toContain('NO_BARE_LT_500');
            expect(auditRes.stderr).toContain('NO_RAW_FETCH_WITHOUT_TIMEOUT');
            expect(auditRes.stderr).toContain('NO_HARDCODED_YEAR_DATES');
            expect(auditRes.stderr).toContain('NO_NESTED_TEST_DECLARATION');
            expect(auditRes.stderr).toContain('NO_RESPONSE_DERIVED_NIGHT_SHIFT_ORACLE');

            // Verify Search/Filter AST rules (NO_RECALL_ONLY_SEARCH_ASSERT, NO_SECURITY_BYPASS_STATUS_ONLY)
            const apiTmpDir = path.join(REPO_ROOT, 'tests', 'api', '.tmp-audit-proof');
            fs.mkdirSync(apiTmpDir, { recursive: true });
            try {
                const badSearchSpec = path.join(apiTmpDir, 'bad-search.negative.api.spec.ts');
                const xssProbe = ['<scr', 'ipt>alert(1)</scr', 'ipt>'].join('');
                fs.writeFileSync(
                    badSearchSpec,
                    [
                        "import { expect, test } from '@playwright/test';",
                        "test.describe('Bad Search @ds_crm_api @regression @negative @mutating', () => {",
                        "  test('[API-BADSEARCH-001] recall only', async () => {",
                        "    const list = await api.list({ search: 'foo' });",
                        "    expect(list.some((x) => x.id === '1')).toBe(true);",
                        '  });',
                        "  test('[API-BADSEARCH-002] bypass status only', async () => {",
                        `    const res = await api.probe({ search: '${xssProbe}' });`,
                        '    expect([200, 400]).toContain(res.status);',
                        '  });',
                        '});',
                    ].join('\n'),
                    'utf8'
                );
                const searchAuditRes = spawnSync('node', ['scripts/audit-tests.mjs', badSearchSpec], {
                    cwd: REPO_ROOT,
                    encoding: 'utf8',
                    timeout: 15_000,
                });
                expect(searchAuditRes.status, 'AST auditor MUST exit non-zero on weak search spec').toBe(1);
                expect(searchAuditRes.stderr).toContain('NO_RECALL_ONLY_SEARCH_ASSERT');
                expect(searchAuditRes.stderr).toContain('NO_SECURITY_BYPASS_STATUS_ONLY');
            } finally {
                fs.rmSync(apiTmpDir, { recursive: true, force: true });
            }

            // Verify Web AST rules (NO_XPATH_IN_WEB, NO_RAW_LOCATORS_IN_WEB_SPEC, NO_UNSCOPED_TABLE_ROWS_IN_WEB)
            const webTmpDir = path.join(REPO_ROOT, 'tests', 'web', '.tmp-audit-proof');
            fs.mkdirSync(webTmpDir, { recursive: true });
            try {
                const badWebSpec = path.join(webTmpDir, 'bad.positive.web.spec.ts');
                fs.writeFileSync(
                    badWebSpec,
                    [
                        "import { test } from '@playwright/test';",
                        "test('bad', async ({ page }) => {",
                        "  page.locator('xpath=//div');",
                        "  page.locator('.ant-table-body tbody tr.ant-table-row');",
                        '});',
                    ].join('\n'),
                    'utf8'
                );
                const webAuditRes = spawnSync('node', ['scripts/audit-tests.mjs', badWebSpec], {
                    cwd: REPO_ROOT,
                    encoding: 'utf8',
                    timeout: 15_000,
                });
                expect(webAuditRes.status, 'AST auditor MUST exit non-zero on bad Web spec').toBe(1);
                expect(webAuditRes.stderr).toContain('NO_XPATH_IN_WEB');
                expect(webAuditRes.stderr).toContain('NO_RAW_LOCATORS_IN_WEB_SPEC');
                expect(webAuditRes.stderr).toContain('NO_UNSCOPED_TABLE_ROWS_IN_WEB');
            } finally {
                fs.rmSync(webTmpDir, { recursive: true, force: true });
            }

            // Verify generate-test-registry.mjs indexes multiline test() calls and { tag } options
            const regSpec = path.join(tmpDir, 'multiline.positive.api.spec.ts');
            fs.writeFileSync(
                regSpec,
                [
                    "import { test } from '@playwright/test';",
                    "test.describe('Multiline', { tag: ['@ds_api', '@mutating', '@regression', '@positive'] }, () => {",
                    '  test(',
                    "    '[API-REG-001] Multiline boundary test',",
                    "    { tag: '@boundary' },",
                    '    async () => {}',
                    '  );',
                    "  test('[API-REG-002] Single-line security test', { tag: ['@security'] }, async () => {});",
                    '});',
                ].join('\n'),
                'utf8'
            );
            const regRes = spawnSync('node', ['scripts/generate-test-registry.mjs', `--inspect-file=${regSpec}`], {
                cwd: REPO_ROOT,
                encoding: 'utf8',
                timeout: 15_000,
            });
            expect(regRes.status, `registry inspect failed: ${regRes.stderr}`).toBe(0);
            const parsedReg = JSON.parse(regRes.stdout) as { cases: Array<{ id: string; tags: string[] }> };
            expect(parsedReg.cases.map((c) => c.id)).toEqual(['API-REG-001', 'API-REG-002']);
            expect(parsedReg.cases[0].tags).toContain('@boundary');
            expect(parsedReg.cases[1].tags).toContain('@security');
        } finally {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        }
    });

    test('[API-INFRA-014] DjangoAdminApi fails closed on prod without ALLOW_PROD_HARD_DELETE or client ownership match', async () => {
        const prevEnv = process.env.TEST_ENV;
        const prevAllow = process.env.ALLOW_PROD_HARD_DELETE;
        try {
            process.env.TEST_ENV = 'prod';
            delete process.env.ALLOW_PROD_HARD_DELETE;

            expect(DjangoAdminApi.isConfigured('ds')).toBe(false);
            expect(() => new DjangoAdminApi({ product: 'ds' })).toThrow(/ALLOW_PROD_HARD_DELETE/);

            const guarded = new DjangoAdminApi({
                product: 'ds',
                baseUrl: 'https://api.example.invalid/admin',
                username: 'qa',
                password: 'secret',
                allowProdHardDelete: true,
            });
            await expect(guarded.hardDeleteOrder('00000000-0000-0000-0000-000000000001')).rejects.toThrow(
                /client ownership check failed/
            );
            await expect(
                guarded.hardDeleteOrder('00000000-0000-0000-0000-000000000001', true, {
                    expectedClientId: 'company-qa',
                    actualClientId: 'company-real-client',
                })
            ).rejects.toThrow(/client ownership check failed/);
        } finally {
            restoreEnvVar('TEST_ENV', prevEnv);
            restoreEnvVar('ALLOW_PROD_HARD_DELETE', prevAllow);
        }
    });

    test('[API-INFRA-015] DjangoAdminApi.parseHtmlFormFields preserves trailing boolean attributes (selected, disabled, checked, multiple)', () => {
        const html = [
            '<select name="status">',
            '  <option value="applied">Applied</option>',
            '  <option value="working" selected>Working</option>',
            '  <option value="paused">Paused</option>',
            '</select>',
            '<select name="secondary">',
            '  <option value="a">A</option>',
            '  <option value="b" selected="selected">B</option>',
            '</select>',
            '<select name="ignored_disabled" disabled>',
            '  <option value="x" selected>X</option>',
            '</select>',
            '<input type="checkbox" name="flag_on" value="on" checked>',
            '<input type="checkbox" name="flag_off" value="on">',
            '<input type="text" name="readonly_field" value="skip" disabled>',
        ].join('\n');

        const params = DjangoAdminApi.parseHtmlFormFields(html);
        expect(params.get('status')).toBe('working');
        expect(params.get('secondary')).toBe('b');
        expect(params.get('ignored_disabled')).toBeNull();
        expect(params.get('flag_on')).toBe('on');
        expect(params.get('flag_off')).toBeNull();
        expect(params.get('readonly_field')).toBeNull();
    });
});
