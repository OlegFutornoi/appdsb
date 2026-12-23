import fs from 'node:fs';
import path from 'node:path';
import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { getEnv } from '@config/env.js';
import { NotificationsApi } from '@shared/api/common/notificationsApi.js';
import { HttpClient } from '@shared/api/httpClient.js';
import {
    createFreshContractorViaApi,
    loginContractorInUi,
    persistAndAttachRatingTelemetry,
    type AppRatingTestContext,
} from '@shared/helpers/appRatingFlow.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { verifyDevicePushTokenRegistered } from '@shared/helpers/milestonePushDiagnostics.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { holdActiveShift } from '@shared/helpers/shiftHold.js';
import {
    PUSH_23739_CITY,
    PUSH_23739_HOURLY_RATE,
    PUSH_23739_HOUSE,
    PUSH_23739_STREET,
    prepareSyntheticContractorViaCrm,
    saveAndVerifySyntheticPassport,
} from '@tests/e2e/ds/milestone-push/support/push-table-23739.support.js';

describe('E2E Seed Rows #3 & #7 on PROD (Keep Alive for 24h Beat) — https://redmine.eco-n-tech.co.uk/issues/23739 @e2e @ds @regression @mutating @orders', () => {
    let ctx: AppRatingTestContext;

    it('[E2E-PUSH23739-004] should seed pending service_contract (#3) and agreed shift (#7) on PROD and keep contractor logged in on iPhone', async () => {
        await allure.addFeature('Push Table Audit #23739 — Rows #3 & #7');
        await allure.addSeverity('normal');

        // 1. Create fresh Contractor 2 (no cleanup registered — MUST stay alive for 24h Beat!)
        const noopCleanup = new CleanupRegistry();
        ctx = await createFreshContractorViaApi('E2E-PUSH-23739-SEED', 2, noopCleanup);
        // Clear any cleanup registered by createFreshContractorViaApi so contractor & order persist
        noopCleanup.clear();

        await prepareSyntheticContractorViaCrm(ctx.contractorId);
        const notificationsApi = new NotificationsApi();

        // 2. Log in on real iPhone & verify push device token stays registered
        await loginContractorInUi(ctx);
        const deviceToken = await verifyDevicePushTokenRegistered(
            notificationsApi,
            ctx.contractorToken,
            ctx.telemetry,
            15_000
        );
        expect(deviceToken.registered).toBe(true);

        // 3. Seed #7: 1 agreed shift in Mykolaiv, 1 UAH (DO NOT delete until cooldown completes)
        const category = ctx.categories[0];
        const { order, shiftId } = await ctx.ordersApi.createVacancyAsHr({
            categoryId: category.id,
            categoryName: category.name,
            testId: 'E2E-PUSH-23739-ROW7',
            city: PUSH_23739_CITY,
            street: PUSH_23739_STREET,
            houseNumber: PUSH_23739_HOUSE,
            hourlyRate: PUSH_23739_HOURLY_RATE,
            timingOverrides: ctx.shiftCfg,
            trackOrder: true,
        });
        const moderated = await ctx.ordersApi.changeOrderStatusAsCrm(order.id, 'active');
        expect(moderated.status).toBe('active');

        await ctx.shiftsApi.applyToShiftAsContractor(ctx.contractorToken, shiftId);
        const appliedShift = await pollUntil(
            () => ctx.shiftsApi.findContractorShiftForOrder(ctx.contractorToken, order.id),
            {
                timeoutMs: 15_000,
                intervalMs: 1000,
                description: `row #7 contractor_shift for order ${order.id}`,
            }
        );
        await ctx.shiftsApi.resolveSecurityCheckIfNeeded(ctx.contractorToken, appliedShift.id);
        await ctx.shiftsApi.assignContractorShiftAsHr(ctx.contractorId, appliedShift.id);
        await ctx.shiftsApi.transitShiftAsContractor(ctx.contractorToken, appliedShift.id, 'start');
        await holdActiveShift(3);
        await ctx.shiftsApi.transitShiftAsContractor(ctx.contractorToken, appliedShift.id, 'stop');
        await ctx.shiftsApi.transitShiftAsContractor(ctx.contractorToken, appliedShift.id, 'report');
        await ctx.shiftsApi.rateShiftAsHr(appliedShift.id, 5, '');
        await ctx.shiftsApi.confirmShiftAsHr(appliedShift.id, 'agreed');
        const agreedAtIso = new Date().toISOString();

        // 4. Seed #3: upload doc -> save passport -> verify (creates pending service_contract in Dubidoc)
        const passportRes = await saveAndVerifySyntheticPassport(ctx.contractorId, ctx.contractorToken);
        expect(passportRes.uploadDocStatus).toBe(201);
        expect(passportRes.saveStatus).toBe(200);
        expect(passportRes.verifyStatus).toBe(200);

        const apiUrl = getEnv().ADMIN_API_URL || '';
        const client = new HttpClient(apiUrl);
        const docsRes = await pollUntil(
            async () => {
                const res = await client.get<{
                    results?: Array<{
                        id?: string;
                        dubidoc_id?: string;
                        document_type?: string;
                        status?: string;
                        signed_at?: string | null;
                    }>;
                }>('/v1/dubidoc/contractors/my/documents/', {
                    headers: { Authorization: `Bearer ${ctx.contractorToken}` },
                });
                const sc = res.data?.results?.find(
                    (d) => d.document_type === 'service_contract' && d.status === 'pending'
                );
                return sc ?? null;
            },
            {
                timeoutMs: 30_000,
                intervalMs: 2000,
                description: 'pending service_contract in Dubidoc',
            }
        );

        const seededAtMs = Date.now();
        const checkAfter24hIso = new Date(seededAtMs + 24 * 60 * 60_000 + 10 * 60_000).toISOString();
        const state = {
            issue: 'https://redmine.eco-n-tech.co.uk/issues/23739',
            env: getEnv().TEST_ENV,
            seededAtIso: new Date(seededAtMs).toISOString(),
            checkRow3AfterIso: checkAfter24hIso,
            contractorId: ctx.contractorId,
            contractorPhoneLast4: ctx.phone.replace(/\D/g, '').slice(-4),
            deviceTokenRegistered: deviceToken.registered,
            deviceCount: deviceToken.deviceCount,
            row7: {
                orderId: order.id,
                orderShiftId: shiftId,
                contractorShiftId: appliedShift.id,
                city: PUSH_23739_CITY,
                hourlyRate: PUSH_23739_HOURLY_RATE,
                agreedAtIso,
            },
            row3: {
                dubidocDoc: docsRes,
                uploadDocStatus: passportRes.uploadDocStatus,
                passportSaveStatus: passportRes.saveStatus,
                passportVerifyStatus: passportRes.verifyStatus,
            },
        };

        const logsDir = path.resolve(process.cwd(), 'logs');
        fs.mkdirSync(logsDir, { recursive: true });
        fs.writeFileSync(path.join(logsDir, 'push-3-7-prod-state.json'), JSON.stringify(state, null, 2), 'utf8');
        await allure.addAttachment('push-3-7-prod-state.json', JSON.stringify(state, null, 2), 'application/json');
        await persistAndAttachRatingTelemetry(ctx);
        ctx.telemetry.logStep(
            99,
            `SEEDED #3 & #7 ON PROD | contractor=${ctx.contractorId} | order#7=${order.id} | sc=${docsRes.id} | checkAfter=${checkAfter24hIso}`
        );
    });
});
