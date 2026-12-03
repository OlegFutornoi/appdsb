import { expect, test } from '@shared/fixtures/apiTest.js';
import { getEnv } from '@config/env.js';
import { buildShiftSchedule } from '@config/shiftTestConfig.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { HttpClient } from '@shared/api/httpClient.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { E2eTelemetry } from '@shared/helpers/e2eTelemetry.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function requireApiUrl(): { apiUrl: string; envName: string } {
    const env = getEnv();
    if (!env.ADMIN_API_URL) {
        throw new Error(`Missing ADMIN_API_URL for ${env.TEST_ENV}`);
    }
    return { apiUrl: env.ADMIN_API_URL, envName: env.TEST_ENV };
}

function extractCreatedId(ok: boolean, data: Record<string, unknown> | undefined): string | undefined {
    return ok && typeof data?.id === 'string' ? data.id : undefined;
}

function extractCompanyList(
    data: { results?: Array<{ id: string }> } | Array<{ id: string }> | undefined
): Array<{ id: string }> {
    return Array.isArray(data) ? data : (data?.results ?? []);
}

function recordOrderCreationHoleIfAny(params: {
    cleanup: CleanupRegistry;
    ordersApi: OrdersApi;
    telemetry: E2eTelemetry;
    holes: Array<{ label: string; status: number; createdId?: string }>;
    label: string;
    ok: boolean;
    status: number;
    data: Record<string, unknown> | undefined;
}): string | undefined {
    const { cleanup, ordersApi, telemetry, holes, label, ok, status, data } = params;
    const createdId = extractCreatedId(ok, data);
    if (createdId) {
        cleanup.register(`Cleanup leaked order (${label}: ${createdId})`, async () => {
            await ordersApi.cleanupOrderAsCrm(createdId);
        });
        holes.push({ label, status, createdId });
        telemetry.recordAnomaly(
            'bug',
            `ORDER_VALIDATION_HOLE_${label.toUpperCase()}`,
            `POST /v1/orders/external/ accepted invalid payload "${label}" with HTTP ${status}`,
            { orderId: createdId }
        );
    } else if (![400, 422].includes(status)) {
        holes.push({ label, status });
        telemetry.recordAnomaly(
            'bug',
            `ORDER_UNEXPECTED_STATUS_${label.toUpperCase()}`,
            `POST /v1/orders/external/ returned unexpected HTTP ${status} on "${label}"`
        );
    }
    return createdId;
}

function registerIdorLeakIfCreated(params: {
    cleanup: CleanupRegistry;
    ordersApi: OrdersApi;
    telemetry: E2eTelemetry;
    hrCompanyId: string;
    foreignCompanyId: string;
    ok: boolean;
    status: number;
    data: Record<string, unknown> | undefined;
}): string | undefined {
    const { cleanup, ordersApi, telemetry, hrCompanyId, foreignCompanyId, ok, status, data } = params;
    const createdId = extractCreatedId(ok, data);
    if (createdId) {
        cleanup.register(`Cleanup IDOR leaked order (${createdId})`, async () => {
            await ordersApi.cleanupOrderAsCrm(createdId);
        });
        telemetry.recordAnomaly(
            'bug',
            'CROSS_COMPANY_ORDER_CREATE_IDOR',
            `HR from company ${hrCompanyId} created order ${createdId} for foreign company ${foreignCompanyId} (HTTP ${status})`
        );
    }
    return createdId;
}

test.describe(
    'Shift Lifecycle — Order Creation Negatives & IDOR',
    {
        tag: [
            '@ds_api', // product
            '@prod', // env
            '@mutating', // safety
            '@regression', // level
            '@negative', // type
            '@boundary', // type
            '@security', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-SHIFT-003] should reject invalid order creation payloads (past date, end < start, amount 0, negative rate, non-leaf category)', async ({
            cleanup,
        }, testInfo) => {
            const { apiUrl, envName } = requireApiUrl();
            const telemetry = new E2eTelemetry('API-SHIFT-003', envName);
            const client = new HttpClient(apiUrl);
            const authApi = new ToworkAuthApi(apiUrl);
            const hrAuth = authApi.createHrAuthManager();
            const ordersApi = new OrdersApi(apiUrl);
            const contractorsApi = new ContractorsApi(apiUrl);

            const hrHeaders = await hrAuth.getAuthHeader();
            const hrProfile = await ordersApi.getHrProfile();
            const [leafCat] = await contractorsApi.getRandomLeafCategories(1);
            const { level0Id } = await contractorsApi.getNonLeafCategoryIds();
            const validSchedule = buildShiftSchedule({ startOffsetMinutes: 15 });

            const basePayload = {
                client: hrProfile.company.id,
                category: leafCat.id,
                name: leafCat.name,
                gender: 'any',
                hourly_rate: '200',
                is_open: true,
                addresses: [{ city: 'Київ', street: 'Хрещатик', house_number: '1' }],
                order_time: [
                    {
                        shift_period: validSchedule.shiftPeriod,
                        shifts: [{ start: validSchedule.startTime, end: validSchedule.endTime, amount: 1 }],
                        hourly_rate: '200',
                    },
                ],
            };

            const cases: Array<{ label: string; body: Record<string, unknown> }> = [
                {
                    label: 'past_shift_date_2020',
                    body: {
                        ...basePayload,
                        order_time: [
                            {
                                shift_period: ['2020-01-10', '2020-01-10'],
                                shifts: [{ start: '09:00', end: '13:00', amount: 1 }],
                                hourly_rate: '200',
                            },
                        ],
                    },
                },
                {
                    label: 'zero_employees_amount_0',
                    body: {
                        ...basePayload,
                        order_time: [
                            {
                                shift_period: validSchedule.shiftPeriod,
                                shifts: [{ start: validSchedule.startTime, end: validSchedule.endTime, amount: 0 }],
                                hourly_rate: '200',
                            },
                        ],
                    },
                },
                {
                    label: 'negative_hourly_rate',
                    body: {
                        ...basePayload,
                        hourly_rate: '-50',
                    },
                },
                {
                    label: 'non_leaf_category_level0',
                    body: {
                        ...basePayload,
                        category: level0Id,
                    },
                },
                {
                    label: 'end_before_start',
                    body: {
                        ...basePayload,
                        order_time: [
                            {
                                shift_period: validSchedule.shiftPeriod,
                                shifts: [{ start: '18:00', end: '10:00', amount: 1 }],
                                hourly_rate: '200',
                            },
                        ],
                    },
                },
                {
                    label: 'empty_order_time',
                    body: {
                        ...basePayload,
                        order_time: [],
                    },
                },
            ];

            const holes: Array<{ label: string; status: number; createdId?: string }> = [];

            for (let idx = 0; idx < cases.length; idx++) {
                const c = cases[idx];
                const res = await client.post<Record<string, unknown>>('/v1/orders/external/', c.body, {
                    headers: hrHeaders,
                });
                assertNoServerInfoLeak(res.data);
                const createdId = recordOrderCreationHoleIfAny({
                    cleanup,
                    ordersApi,
                    telemetry,
                    holes,
                    label: c.label,
                    ok: res.ok,
                    status: res.status,
                    data: res.data,
                });
                telemetry.logStep(
                    idx + 1,
                    `${c.label} -> HTTP ${res.status}${createdId ? ` (HOLE: created ${createdId})` : ''}`
                );
            }

            const report = telemetry.buildReport();
            await testInfo.attach('order-creation-negative-report.json', {
                body: JSON.stringify(report, null, 2),
                contentType: 'application/json',
            });

            expect(holes, `Backend accepted invalid order payloads or returned 5xx: ${JSON.stringify(holes)}`).toEqual(
                []
            );
        });

        test('[API-SHIFT-004] should block cross-company IDOR when HR attempts to create an order for another company UUID', async ({
            cleanup,
        }, testInfo) => {
            const { apiUrl, envName } = requireApiUrl();
            const telemetry = new E2eTelemetry('API-SHIFT-004', envName);
            const client = new HttpClient(apiUrl);
            const authApi = new ToworkAuthApi(apiUrl);
            const hrAuth = authApi.createHrAuthManager();
            const crmAuth = authApi.createRoleAuthManager('agent');
            const ordersApi = new OrdersApi(apiUrl);
            const contractorsApi = new ContractorsApi(apiUrl);

            const hrHeaders = await hrAuth.getAuthHeader();
            const crmHeaders = await crmAuth.getAuthHeader();
            const hrProfile = await ordersApi.getHrProfile();

            // Find a DIFFERENT real company UUID via CRM list
            const companiesRes = await client.get<{ results?: Array<{ id: string }> } | Array<{ id: string }>>(
                '/v1/companies/company/',
                { headers: crmHeaders, query: { limit: 10 } }
            );
            expect(companiesRes.ok, `GET /v1/companies/company/ failed (${companiesRes.status})`).toBe(true);
            const companiesList = extractCompanyList(companiesRes.data);
            const foreignCompany = companiesList.find((c) => c.id && c.id !== hrProfile.company.id);
            expect(foreignCompany?.id).toBeTruthy();

            const [leafCat] = await contractorsApi.getRandomLeafCategories(1);
            const schedule = buildShiftSchedule({ startOffsetMinutes: 15 });

            const res = await client.post<Record<string, unknown>>(
                '/v1/orders/external/',
                {
                    client: foreignCompany!.id,
                    category: leafCat.id,
                    name: leafCat.name,
                    gender: 'any',
                    hourly_rate: '200',
                    is_open: true,
                    addresses: [{ city: 'Київ', street: 'Хрещатик', house_number: '1' }],
                    order_time: [
                        {
                            shift_period: schedule.shiftPeriod,
                            shifts: [{ start: schedule.startTime, end: schedule.endTime, amount: 1 }],
                            hourly_rate: '200',
                        },
                    ],
                },
                { headers: hrHeaders }
            );

            const createdId = registerIdorLeakIfCreated({
                cleanup,
                ordersApi,
                telemetry,
                hrCompanyId: hrProfile.company.id,
                foreignCompanyId: foreignCompany!.id,
                ok: res.ok,
                status: res.status,
                data: res.data,
            });
            assertNoServerInfoLeak(res.data);

            telemetry.logStep(
                1,
                `HR create order for foreign company (${foreignCompany!.id}) -> HTTP ${res.status}${createdId ? ` (IDOR HOLE: ${createdId})` : ''}`
            );

            await testInfo.attach('idor-report.json', {
                body: JSON.stringify(telemetry.buildReport(), null, 2),
                contentType: 'application/json',
            });

            expect([403, 404]).toContain(res.status);
        });
    }
);
