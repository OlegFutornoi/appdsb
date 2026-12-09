import { expect, test } from '@shared/fixtures/apiTest.js';
import { requireDsbShiftApiEnv } from '@config/env.js';
import { getShiftTestConfig } from '@config/shiftTestConfig.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { hrShiftStatusResponseSchema } from '@shared/api/common/schemas/shift.schema.js';
import { createDsbShiftForRating } from '@shared/helpers/dsbShiftRatingFlow.js';
import {
    SHIFT_RATING_BVA_CASES,
    SHIFT_RATING_ERRORS,
    SHIFT_RATING_ID_BVA_CASES,
    SHIFT_RATING_INJECTION_COMMENT,
    SHIFT_RATING_MASS_ASSIGNMENT_OVERRIDES,
} from '@shared/helpers/shiftRatingCases.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function stringifyErrorBody(data: unknown): string {
    return typeof data === 'string' ? data : JSON.stringify(data);
}

test.describe(
    'DSB Shift Rating — Rate Agreed Shift Negative, BVA & OWASP Security — https://redmine.eco-n-tech.co.uk/issues/23575',
    {
        tag: [
            '@dsb_api', // product
            '@mutating', // safety
            '@regression', // level
            '@negative', // type
            '@boundary', // type
            '@security', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[DSB-SHIFT-006] should reject rating shifts in applied and assigned statuses without listing agreed in error text', async ({
            cleanup,
            leaseSlot,
        }, testInfo) => {
            const dsbEnv = requireDsbShiftApiEnv();
            await leaseSlot(`dsb-contractor-${dsbEnv.slot}`);
            test.setTimeout(120_000);

            const ctx = await createDsbShiftForRating({
                testId: 'DSB-SHIFT-006',
                targetStage: 'applied',
                cleanup,
                alwaysCleanup: true,
            });

            try {
                // 1. Attempt to rate in `applied` status
                const appliedRes = await ctx.telemetry.measure('4.rate_in_applied_status', () =>
                    ctx.shiftsApi.rateShiftViaShiftRatingAsHrRaw(ctx.contractorShiftId, 5, '')
                );
                expect(appliedRes.status).toBe(400);
                assertNoServerInfoLeak(appliedRes.data);
                const appliedBody = stringifyErrorBody(appliedRes.data);
                expect(appliedBody).toContain(SHIFT_RATING_ERRORS.BLOCKED_STATUS_PREFIX);
                expect(appliedBody).not.toContain(SHIFT_RATING_ERRORS.FORBIDDEN_AGREED_MENTION);

                const detailAfterApplied = await ctx.shiftsApi.getHrShiftDetail(ctx.contractorShiftId);
                expect(detailAfterApplied.status).toBe('applied');
                expect(detailAfterApplied.control_rating ?? null).toBeNull();

                // 2. Assign shift and attempt to rate in `assigned` status
                await ctx.telemetry.measure('5.hr_assign_shift', () =>
                    ctx.shiftsApi.assignContractorShiftAsHr(ctx.contractorId, ctx.contractorShiftId)
                );
                const assignedRes = await ctx.telemetry.measure('6.rate_in_assigned_status', () =>
                    ctx.shiftsApi.rateShiftViaShiftRatingAsHrRaw(ctx.contractorShiftId, 4, 'blocked')
                );
                expect(assignedRes.status).toBe(400);
                assertNoServerInfoLeak(assignedRes.data);
                const assignedBody = stringifyErrorBody(assignedRes.data);
                expect(assignedBody).toContain(SHIFT_RATING_ERRORS.BLOCKED_STATUS_PREFIX);
                expect(assignedBody).not.toContain(SHIFT_RATING_ERRORS.FORBIDDEN_AGREED_MENTION);

                const detailAfterAssigned = await ctx.shiftsApi.getHrShiftDetail(ctx.contractorShiftId);
                expect(detailAfterAssigned.status).toBe('assigned');
                expect(detailAfterAssigned.control_rating ?? null).toBeNull();
            } finally {
                await ctx.ordersApi.cleanupOrderIfEnabled(ctx.orderId, true, () => cleanup.clear());
                await testInfo.attach('e2e-telemetry-report.json', {
                    body: JSON.stringify(ctx.telemetry.buildReport(), null, 2),
                    contentType: 'application/json',
                });
            }
        });

        test('[DSB-SHIFT-007] should reject repeat rating on an already-rated agreed shift across both shift-rating and orders endpoints', async ({
            cleanup,
            leaseSlot,
        }, testInfo) => {
            const dsbEnv = requireDsbShiftApiEnv();
            await leaseSlot(`dsb-contractor-${dsbEnv.slot}`);
            const shiftCfg = getShiftTestConfig();
            test.setTimeout(Math.max(150_000, shiftCfg.workHoldSeconds * 1000 + 120_000));

            const ctx = await createDsbShiftForRating({
                testId: 'DSB-SHIFT-007',
                targetStage: 'agreed',
                cleanup,
                alwaysCleanup: true,
            });
            const initialRating = 4;
            const initialComment = 'AQATEST DSB-SHIFT-007 initial immutable rating';

            try {
                // 1. Initial valid rating
                const rated = await ctx.telemetry.measure('7.initial_valid_rating', () =>
                    ctx.shiftsApi.rateShiftViaShiftRatingAsHr(ctx.contractorShiftId, initialRating, initialComment)
                );
                expect(rated.status).toBe('agreed');
                expect(rated.control_rating).toBe(initialRating);

                // 2. Repeat rating via /shift-rating/.../rate/ must be rejected with 400
                const repeatShiftRating = await ctx.telemetry.measure('8a.repeat_rate_via_shift_rating', () =>
                    ctx.shiftsApi.rateShiftViaShiftRatingAsHrRaw(ctx.contractorShiftId, 5, 'second attempt')
                );
                expect(repeatShiftRating.status).toBe(400);
                assertNoServerInfoLeak(repeatShiftRating.data);
                expect(stringifyErrorBody(repeatShiftRating.data)).toContain(SHIFT_RATING_ERRORS.ALREADY_RATED);

                // 3. Repeat rating via /orders/.../rate/ must also be rejected with 400
                const repeatOrders = await ctx.telemetry.measure('8b.repeat_rate_via_orders', () =>
                    ctx.shiftsApi.rateShiftViaOrdersAsHrRaw(ctx.contractorShiftId, {
                        control_rating: 1,
                        control_comment: 'override attempt',
                    })
                );
                expect(repeatOrders.status).toBe(400);
                assertNoServerInfoLeak(repeatOrders.data);
                expect(stringifyErrorBody(repeatOrders.data)).toContain(SHIFT_RATING_ERRORS.ALREADY_RATED);

                // 4. Verify persisted rating and status remain immutable
                const persisted = await ctx.telemetry.measure('9.verify_immutability_on_get', () =>
                    ctx.shiftsApi.getHrShiftDetail(ctx.contractorShiftId)
                );
                expect(persisted.status).toBe('agreed');
                expect(persisted.control_rating).toBe(initialRating);
                expect(persisted.control_comment).toBe(initialComment);
            } finally {
                await ctx.ordersApi.cleanupOrderIfEnabled(ctx.orderId, true, () => cleanup.clear());
                await testInfo.attach('e2e-telemetry-report.json', {
                    body: JSON.stringify(ctx.telemetry.buildReport(), null, 2),
                    contentType: 'application/json',
                });
            }
        });

        test('[DSB-SHIFT-008] should reject out-of-range control_rating BVA payloads and invalid contractor_shift_id identifiers', async ({
            cleanup,
            leaseSlot,
        }, testInfo) => {
            const dsbEnv = requireDsbShiftApiEnv();
            await leaseSlot(`dsb-contractor-${dsbEnv.slot}`);
            const shiftCfg = getShiftTestConfig();
            test.setTimeout(Math.max(150_000, shiftCfg.workHoldSeconds * 1000 + 120_000));

            const ctx = await createDsbShiftForRating({
                testId: 'DSB-SHIFT-008',
                targetStage: 'agreed',
                cleanup,
                alwaysCleanup: true,
            });

            try {
                // 1. Scalar BVA on control_rating against an unrated agreed shift
                for (const bvaCase of SHIFT_RATING_BVA_CASES) {
                    const res = await ctx.shiftsApi.probeShiftRatingRaw(ctx.contractorShiftId, bvaCase.body);
                    expect(
                        bvaCase.expectedStatuses,
                        `BVA "${bvaCase.label}" returned unexpected HTTP ${res.status}`
                    ).toContain(res.status);
                    assertNoServerInfoLeak(res.data);
                }

                // Confirm shift remains unrated after all BVA rejections
                const persisted = await ctx.shiftsApi.getHrShiftDetail(ctx.contractorShiftId);
                expect(persisted.status).toBe('agreed');
                expect(persisted.control_rating ?? null).toBeNull();

                // 2. Identifier BVA (nil UUID & malformed UUID)
                for (const idCase of SHIFT_RATING_ID_BVA_CASES) {
                    const res = await ctx.shiftsApi.probeShiftRatingRaw(idCase.contractorShiftId, {
                        control_rating: 5,
                    });
                    expect(
                        idCase.expectedStatuses,
                        `ID BVA "${idCase.label}" returned unexpected HTTP ${res.status}`
                    ).toContain(res.status);
                    assertNoServerInfoLeak(res.data);
                }
            } finally {
                await ctx.ordersApi.cleanupOrderIfEnabled(ctx.orderId, true, () => cleanup.clear());
                await testInfo.attach('e2e-telemetry-report.json', {
                    body: JSON.stringify(ctx.telemetry.buildReport(), null, 2),
                    contentType: 'application/json',
                });
            }
        });

        test('[DSB-SHIFT-009] should enforce OWASP API2/API5 auth & RBAC and API3/API8 mass-assignment & injection hygiene', async ({
            cleanup,
            leaseSlot,
        }, testInfo) => {
            const dsbEnv = requireDsbShiftApiEnv();
            await leaseSlot(`dsb-contractor-${dsbEnv.slot}`);
            const shiftCfg = getShiftTestConfig();
            test.setTimeout(Math.max(150_000, shiftCfg.workHoldSeconds * 1000 + 120_000));

            const ctx = await createDsbShiftForRating({
                testId: 'DSB-SHIFT-009',
                targetStage: 'agreed',
                cleanup,
                alwaysCleanup: true,
            });
            const originalToPay = ctx.agreedShift?.to_pay;

            try {
                // 1. OWASP API2: Missing Authorization header -> 401
                const noAuth = await ctx.shiftsApi.probeShiftRatingRaw(
                    ctx.contractorShiftId,
                    { control_rating: 5 },
                    { auth: 'none' }
                );
                expect(noAuth.status).toBe(401);
                assertNoServerInfoLeak(noAuth.data);

                // 2. OWASP API2: Malformed / invalid JWT -> 401
                const invalidAuth = await ctx.shiftsApi.probeShiftRatingRaw(
                    ctx.contractorShiftId,
                    { control_rating: 5 },
                    { auth: 'invalid' }
                );
                expect(invalidAuth.status).toBe(401);
                assertNoServerInfoLeak(invalidAuth.data);

                // 3. OWASP API5 (BFLA): Contractor JWT calling HR shift-rating endpoint -> 403
                const contractorRes = await ctx.shiftsApi.probeShiftRatingRaw(
                    ctx.contractorShiftId,
                    { control_rating: 5 },
                    { auth: 'token', token: ctx.contractorToken }
                );
                expect([401, 403]).toContain(contractorRes.status);
                assertNoServerInfoLeak(contractorRes.data);

                // 4. OWASP API3 (BOPLA / Mass Assignment) + API8 (XSS/SQLi comment safety)
                const massRes = await ctx.shiftsApi.probeShiftRatingRaw(ctx.contractorShiftId, {
                    control_rating: 5,
                    control_comment: SHIFT_RATING_INJECTION_COMMENT,
                    ...SHIFT_RATING_MASS_ASSIGNMENT_OVERRIDES,
                });
                expect(massRes.status).toBe(200);
                assertNoServerInfoLeak(massRes.data);

                const parsed = assertSchema(
                    hrShiftStatusResponseSchema,
                    massRes.data,
                    'POST /shift-rating/.../rate/ (mass assignment + injection check)'
                );
                expect(parsed.status).toBe('agreed');
                expect(parsed.control_rating).toBe(5);
                expect(parsed.control_name).toBe(ctx.hrProfile.name);
                expect(parsed.control_phone).toBe(ctx.hrProfile.phone);
                expect(parsed.to_pay).toBe(originalToPay);

                // Re-fetch via GET to confirm privileged fields were never persisted
                const persisted = await ctx.shiftsApi.getHrShiftDetail(ctx.contractorShiftId);
                expect(persisted.status).toBe('agreed');
                expect(persisted.control_rating).toBe(5);
                expect(persisted.control_name).toBe(ctx.hrProfile.name);
                expect(persisted.control_phone).toBe(ctx.hrProfile.phone);
                expect(persisted.to_pay).toBe(originalToPay);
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
