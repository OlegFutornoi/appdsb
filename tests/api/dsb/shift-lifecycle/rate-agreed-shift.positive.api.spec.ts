import { expect, test } from '@shared/fixtures/apiTest.js';
import { requireDsbShiftApiEnv } from '@config/env.js';
import { getShiftTestConfig } from '@config/shiftTestConfig.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { hrShiftStatusResponseSchema } from '@shared/api/common/schemas/shift.schema.js';
import { createDsbShiftForRating } from '@shared/helpers/dsbShiftRatingFlow.js';

test.describe(
    'DSB Shift Rating — Rate Agreed Shift Without Prior Rating (Live) — https://redmine.eco-n-tech.co.uk/issues/23575',
    {
        tag: [
            '@dsb_api', // product
            '@prod', // environment
            '@mutating', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[DSB-SHIFT-003] should allow HR to rate an agreed shift (rating 4 with comment) and persist control metadata', async ({
            cleanup,
            leaseSlot,
        }, testInfo) => {
            const dsbEnv = requireDsbShiftApiEnv();
            await leaseSlot(`dsb-contractor-${dsbEnv.slot}`);
            const shiftCfg = getShiftTestConfig();
            test.setTimeout(Math.max(150_000, shiftCfg.workHoldSeconds * 1000 + 120_000));

            const ctx = await createDsbShiftForRating({
                testId: 'DSB-SHIFT-003',
                targetStage: 'agreed',
                cleanup,
            });
            const ratingValue = 4;
            const ratingComment = 'AQATEST DSB-SHIFT-003 post-agreed rating 4/5 with comment';

            try {
                const rated = await ctx.telemetry.measure('7.hr_rate_agreed_shift_4_with_comment', () =>
                    ctx.shiftsApi.rateShiftViaShiftRatingAsHr(ctx.contractorShiftId, ratingValue, ratingComment)
                );
                expect(rated.status).toBe('agreed');
                expect(rated.control_rating).toBe(ratingValue);
                expect(rated.control_comment).toBe(ratingComment);
                expect(rated.control_name).toBe(ctx.hrProfile.name);
                expect(rated.control_phone).toBe(ctx.hrProfile.phone);

                const persisted = await ctx.telemetry.measure('8.verify_rating_persisted_on_get', () =>
                    ctx.shiftsApi.getHrShiftDetail(ctx.contractorShiftId)
                );
                expect(persisted.status).toBe('agreed');
                expect(persisted.control_rating).toBe(ratingValue);
                expect(persisted.control_comment).toBe(ratingComment);
                expect(persisted.control_name).toBe(ctx.hrProfile.name);
                expect(persisted.control_phone).toBe(ctx.hrProfile.phone);
            } finally {
                await ctx.ordersApi.cleanupOrderIfEnabled(ctx.orderId, ctx.shiftCfg.cleanupAfterTest, () =>
                    cleanup.clear()
                );
                await testInfo.attach('e2e-telemetry-report.json', {
                    body: JSON.stringify(ctx.telemetry.buildReport(), null, 2),
                    contentType: 'application/json',
                });
            }
        });
    }
);

test.describe(
    'DSB Shift Rating — Rate Agreed Shift Without Prior Rating (Positive) — https://redmine.eco-n-tech.co.uk/issues/23575',
    {
        tag: [
            '@dsb_api', // product
            '@mutating', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[DSB-SHIFT-004] should allow HR to rate an agreed shift with max rating 5 without comment', async ({
            cleanup,
            leaseSlot,
        }, testInfo) => {
            const dsbEnv = requireDsbShiftApiEnv();
            await leaseSlot(`dsb-contractor-${dsbEnv.slot}`);
            const shiftCfg = getShiftTestConfig();
            test.setTimeout(Math.max(150_000, shiftCfg.workHoldSeconds * 1000 + 120_000));

            const ctx = await createDsbShiftForRating({
                testId: 'DSB-SHIFT-004',
                targetStage: 'agreed',
                cleanup,
                alwaysCleanup: true,
            });

            try {
                const rawRes = await ctx.telemetry.measure('7.hr_rate_agreed_shift_5_no_comment', () =>
                    ctx.shiftsApi.probeShiftRatingRaw(ctx.contractorShiftId, { control_rating: 5 })
                );
                expect(rawRes.status).toBe(200);
                const rated = assertSchema(
                    hrShiftStatusResponseSchema,
                    rawRes.data,
                    'POST /shift-rating/.../rate/ (rating=5, omitted comment)'
                );
                expect(rated.status).toBe('agreed');
                expect(rated.control_rating).toBe(5);
                expect(rated.control_comment ?? '').toBe('');
                expect(rated.control_name).toBe(ctx.hrProfile.name);
                expect(rated.control_phone).toBe(ctx.hrProfile.phone);

                const persisted = await ctx.telemetry.measure('8.verify_rating_5_persisted_on_get', () =>
                    ctx.shiftsApi.getHrShiftDetail(ctx.contractorShiftId)
                );
                expect(persisted.status).toBe('agreed');
                expect(persisted.control_rating).toBe(5);
                expect(persisted.control_name).toBe(ctx.hrProfile.name);
                expect(persisted.control_phone).toBe(ctx.hrProfile.phone);
            } finally {
                await ctx.ordersApi.cleanupOrderIfEnabled(ctx.orderId, true, () => cleanup.clear());
                await testInfo.attach('e2e-telemetry-report.json', {
                    body: JSON.stringify(ctx.telemetry.buildReport(), null, 2),
                    contentType: 'application/json',
                });
            }
        });

        test('[DSB-SHIFT-005] should allow HR to rate an agreed shift with min boundary rating 1 and comment', async ({
            cleanup,
            leaseSlot,
        }, testInfo) => {
            const dsbEnv = requireDsbShiftApiEnv();
            await leaseSlot(`dsb-contractor-${dsbEnv.slot}`);
            const shiftCfg = getShiftTestConfig();
            test.setTimeout(Math.max(150_000, shiftCfg.workHoldSeconds * 1000 + 120_000));

            const ctx = await createDsbShiftForRating({
                testId: 'DSB-SHIFT-005',
                targetStage: 'agreed',
                cleanup,
                alwaysCleanup: true,
            });
            const ratingComment = 'AQATEST DSB-SHIFT-005 min boundary rating 1/5';

            try {
                const rated = await ctx.telemetry.measure('7.hr_rate_agreed_shift_1_with_comment', () =>
                    ctx.shiftsApi.rateShiftViaShiftRatingAsHr(ctx.contractorShiftId, 1, ratingComment)
                );
                expect(rated.status).toBe('agreed');
                expect(rated.control_rating).toBe(1);
                expect(rated.control_comment).toBe(ratingComment);
                expect(rated.control_name).toBe(ctx.hrProfile.name);
                expect(rated.control_phone).toBe(ctx.hrProfile.phone);

                const persisted = await ctx.telemetry.measure('8.verify_rating_1_persisted_on_get', () =>
                    ctx.shiftsApi.getHrShiftDetail(ctx.contractorShiftId)
                );
                expect(persisted.status).toBe('agreed');
                expect(persisted.control_rating).toBe(1);
                expect(persisted.control_comment).toBe(ratingComment);
                expect(persisted.control_name).toBe(ctx.hrProfile.name);
                expect(persisted.control_phone).toBe(ctx.hrProfile.phone);
            } finally {
                await ctx.ordersApi.cleanupOrderIfEnabled(ctx.orderId, true, () => cleanup.clear());
                await testInfo.attach('e2e-telemetry-report.json', {
                    body: JSON.stringify(ctx.telemetry.buildReport(), null, 2),
                    contentType: 'application/json',
                });
            }
        });
    }
);
