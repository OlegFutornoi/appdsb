import { expect } from '@playwright/test';
import { z } from 'zod';
import { getEnv, requireDualContractorApiEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { CompanySecurityApi } from '@shared/api/ds/companySecurityApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { ShiftQueueApi } from '@shared/api/ds/shiftQueueApi.js';
import type { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { generateContractorData } from '@shared/helpers/contractorDataFactory.js';
import { getKyivDateOffset } from '@shared/helpers/feedCalendarCases.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { buildKyivShiftOrderTime } from '@shared/helpers/securityCheckCases.js';

export interface ContractorActor {
    token: string;
    contractorId: string;
    phone: string;
}

export interface CoreCrmShiftQueueDataset {
    orderId: string;
    orderName: string;
    formNumber: string;
    day1Str: string;
    day2Str: string;
    fullQueueShiftId: string;
    openQueueShiftId: string;
    eqDecoyShiftId: string;
    mr680DecoyShiftId: string;
    csAFullId: string;
    csBFullId: string;
    csAOpenId: string;
    csBOpenId: string;
    actorA: ContractorActor;
    actorB: ContractorActor;
    categoryId: string;
    categoryName: string;
}

export interface EmptyOverlapOrderDataset {
    orderId: string;
    orderName: string;
    formNumber: string;
    shiftId: string;
    csBOverlapId: string;
}

export interface SbCrmShiftQueueDataset {
    companyId: string;
    sbOrderId: string;
    sbOrderName: string;
    sbConfirmShiftId: string;
    sbRejectShiftId: string;
    csAConfirmId: string;
    csBConfirmId: string;
    csARejectId: string;
    csBRejectId: string;
    actorA: ContractorActor;
    freshB: ContractorActor;
}

export interface PastCrmShiftQueueDataset {
    orderId: string;
    shiftId: string;
    csAId: string;
    csBId: string;
}

export async function ensureDualCrmQueueActors(cleanup: CleanupRegistry): Promise<{
    actorA: ContractorActor;
    actorB: ContractorActor;
    categoryId: string;
    categoryName: string;
}> {
    const env = requireDualContractorApiEnv();
    const contractorsApi = new ContractorsApi(env.ADMIN_API_URL);
    const a = await contractorsApi.ensureContractorSession(env.DS_CONTRACTOR_1_PHONE, env.DS_CONTRACTOR_1_OTP, cleanup);
    const b = await contractorsApi.ensureContractorSession(env.DS_CONTRACTOR_2_PHONE, env.DS_CONTRACTOR_2_OTP, cleanup);
    const leaves = await contractorsApi.getLeafCategories();
    const cat = requireDefined(leaves[0], 'Expected at least 1 leaf category for CRM shift-queue seeding');

    return {
        actorA: { ...a, phone: env.DS_CONTRACTOR_1_PHONE },
        actorB: { ...b, phone: env.DS_CONTRACTOR_2_PHONE },
        categoryId: cat.id,
        categoryName: cat.name,
    };
}

/**
 * Seeds D2 (Q-CORE): 4 shifts across 2 days with explicit is_security_check_required=false:
 * - S_FULL_Q      (day1 09:00-13:00, cap=1): A=assigned, B=applied (included, is_full=true)
 * - S_EQ_DECOY    (day1 14:00-17:00, cap=2): A=assigned, B=applied (excluded: 1+1 == 2)
 * - S_MR680_DECOY (day2 09:00-12:00, cap=5): A=assigned, B=assigned (excluded: 2+0 <= 5)
 * - S_OPEN_Q      (day2 14:00-18:00, cap=1): A=applied -> poll apps=1 -> B=applied (included, FIFO A<B)
 */
export async function seedCoreCrmShiftQueueDataset(options: {
    testId: string;
    cleanup: CleanupRegistry;
    dayOffset?: number;
    actors?: Awaited<ReturnType<typeof ensureDualCrmQueueActors>>;
}): Promise<CoreCrmShiftQueueDataset> {
    const actors = options.actors ?? (await ensureDualCrmQueueActors(options.cleanup));
    const ordersApi = new OrdersApi();
    const shiftsApi = new ShiftsApi();
    const queueApi = new ShiftQueueApi();

    const dayOffset = options.dayOffset ?? 3;
    const day1Str = getKyivDateOffset(dayOffset);
    const day2Str = getKyivDateOffset(dayOffset + 1);
    const orderName = `CRMQUEUE-${options.testId}-${Date.now().toString(36).toUpperCase()}`;

    const { order } = await ordersApi.createVacancyAsHr({
        categoryId: actors.categoryId,
        categoryName: actors.categoryName,
        testId: orderName,
        explicitSchedule: { dateStr: day1Str, startTime: '09:00', endTime: '13:00' },
        amount: 1,
        hourlyRate: '220',
        extraPayloadFields: {
            name: orderName,
            is_security_check_required: false,
            order_time: [
                {
                    shift_period: [day1Str, day1Str],
                    shifts: [
                        { start: '09:00', end: '13:00', amount: 1 },
                        { start: '14:00', end: '17:00', amount: 2 },
                    ],
                    hourly_rate: '220',
                },
                {
                    shift_period: [day2Str, day2Str],
                    shifts: [
                        { start: '09:00', end: '12:00', amount: 5 },
                        { start: '14:00', end: '18:00', amount: 1 },
                    ],
                    hourly_rate: '220',
                },
            ],
        },
    });
    options.cleanup.register(`cleanup Q-CORE order ${order.id}`, async () => {
        await ordersApi.cleanupOrderAsCrm(order.id);
    });
    await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

    const shifts = await queueApi.getCrmV1OrderShiftsWithAccepted(order.id, { actor: 'agent' });
    const oneEmpShifts = [...shifts]
        .filter((s) => s.count_employees === 1)
        .sort((a, b) => new Date(a.date_start).getTime() - new Date(b.date_start).getTime());
    const fullShift = requireDefined(oneEmpShifts[0], `S_FULL_Q missing on order ${order.id}`);
    const openShift = requireDefined(oneEmpShifts[1], `S_OPEN_Q missing on order ${order.id}`);
    const eqDecoyShift = requireDefined(
        shifts.find((s) => s.count_employees === 2),
        `S_EQ_DECOY missing on order ${order.id}`
    );
    const mr680DecoyShift = requireDefined(
        shifts.find((s) => s.count_employees === 5),
        `S_MR680_DECOY missing on order ${order.id}`
    );

    // S_FULL_Q: A assigned, B applied
    const csAFullId = await shiftsApi.applyToShiftAsContractor(actors.actorA.token, fullShift.id, order.id);
    await shiftsApi.resolveSecurityCheckIfNeeded(actors.actorA.token, csAFullId);
    await shiftsApi.assignContractorShiftAsHr(actors.actorA.contractorId, csAFullId);
    const csBFullId = await shiftsApi.applyToShiftAsContractor(actors.actorB.token, fullShift.id, order.id);

    // S_EQ_DECOY: A assigned, B applied (1 + 1 == 2)
    const csAEqId = await shiftsApi.applyToShiftAsContractor(actors.actorA.token, eqDecoyShift.id, order.id);
    await shiftsApi.resolveSecurityCheckIfNeeded(actors.actorA.token, csAEqId);
    await shiftsApi.assignContractorShiftAsHr(actors.actorA.contractorId, csAEqId);
    await shiftsApi.applyToShiftAsContractor(actors.actorB.token, eqDecoyShift.id, order.id);

    // S_MR680_DECOY: A assigned, B assigned (2 + 0 <= 5)
    const csAMrId = await shiftsApi.applyToShiftAsContractor(actors.actorA.token, mr680DecoyShift.id, order.id);
    await shiftsApi.resolveSecurityCheckIfNeeded(actors.actorA.token, csAMrId);
    await shiftsApi.assignContractorShiftAsHr(actors.actorA.contractorId, csAMrId);
    const csBMrId = await shiftsApi.applyToShiftAsContractor(actors.actorB.token, mr680DecoyShift.id, order.id);
    await shiftsApi.resolveSecurityCheckIfNeeded(actors.actorB.token, csBMrId);
    await shiftsApi.assignContractorShiftAsHr(actors.actorB.contractorId, csBMrId);

    // S_OPEN_Q: A applied -> poll apps=1 -> B applied (guarantees strict FIFO A < B without sleep)
    const csAOpenId = await shiftsApi.applyToShiftAsContractor(actors.actorA.token, openShift.id, order.id);
    await pollUntil(
        async () => {
            const list = await queueApi.getV2OrderShifts(order.id, { actor: 'anon' });
            const target = list.find((s) => s.id === openShift.id);
            return target && target.applications_count === 1 ? target : null;
        },
        { timeoutMs: 15_000, intervalMs: 300, description: `S_OPEN_Q (${openShift.id}) applications_count === 1` }
    );
    const csBOpenId = await shiftsApi.applyToShiftAsContractor(actors.actorB.token, openShift.id, order.id);

    await pollUntil(
        async () => {
            const q = await queueApi.getCrmShiftQueue(order.id, { actor: 'agent' });
            return q.length === 2 ? q : null;
        },
        { timeoutMs: 15_000, intervalMs: 300, description: `Q-CORE (${order.id}) shift-queue length === 2` }
    );

    const detail = await ordersApi.getCrmOrderDetail(order.id);
    return {
        orderId: order.id,
        orderName,
        formNumber: detail.form_number,
        day1Str,
        day2Str,
        fullQueueShiftId: fullShift.id,
        openQueueShiftId: openShift.id,
        eqDecoyShiftId: eqDecoyShift.id,
        mr680DecoyShiftId: mr680DecoyShift.id,
        csAFullId,
        csBFullId,
        csAOpenId,
        csBOpenId,
        actorA: actors.actorA,
        actorB: actors.actorB,
        categoryId: actors.categoryId,
        categoryName: actors.categoryName,
    };
}

/**
 * Seeds D3 (Q-EMPTY-OVERLAP): empty shift-queue order aligned to D2.S_OPEN_Q (day2 14:00-18:00),
 * with Contractor B assigned so B has a real is_overlapped entry on D2.S_OPEN_Q while A stays clean.
 */
export async function seedEmptyOverlapOrderDataset(options: {
    testId: string;
    cleanup: CleanupRegistry;
    day2Str: string;
    actorB: ContractorActor;
    categoryId: string;
    categoryName: string;
}): Promise<EmptyOverlapOrderDataset> {
    const ordersApi = new OrdersApi();
    const shiftsApi = new ShiftsApi();
    const queueApi = new ShiftQueueApi();
    const orderName = `CRMQUEUE-OVL-${options.testId}-${Date.now().toString(36).toUpperCase()}`;

    const { order } = await ordersApi.createVacancyAsHr({
        categoryId: options.categoryId,
        categoryName: options.categoryName,
        testId: orderName,
        explicitSchedule: { dateStr: options.day2Str, startTime: '14:00', endTime: '18:00' },
        amount: 2,
        hourlyRate: '220',
        extraPayloadFields: {
            name: orderName,
            is_security_check_required: false,
        },
    });
    options.cleanup.register(`cleanup Q-EMPTY-OVERLAP order ${order.id}`, async () => {
        await ordersApi.cleanupOrderAsCrm(order.id);
    });
    await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

    const shifts = await queueApi.getCrmV1OrderShiftsWithAccepted(order.id, { actor: 'agent' });
    const shift = requireDefined(shifts[0], `Shift missing on overlap order ${order.id}`);

    const csBOverlapId = await shiftsApi.applyToShiftAsContractor(options.actorB.token, shift.id, order.id);
    await shiftsApi.resolveSecurityCheckIfNeeded(options.actorB.token, csBOverlapId);
    await shiftsApi.assignContractorShiftAsHr(options.actorB.contractorId, csBOverlapId);

    const detail = await ordersApi.getCrmOrderDetail(order.id);
    return {
        orderId: order.id,
        orderName,
        formNumber: detail.form_number,
        shiftId: shift.id,
        csBOverlapId,
    };
}

/**
 * Seeds D4 (Q-SB): snapshots & enables company SB, recreates fresh unverified Contractor B (slot2),
 * creates 2 shifts >=61h (cap=1) with A=applied (SB pre-confirmed) and B=security_check on both.
 * Caller MUST hold `leaseSlot('ds-company-security')`, `leaseSlot('ds-contractor-1')`, and `leaseSlot('ds-contractor-2')`.
 */
export async function seedSbCrmShiftQueueDataset(options: {
    testId: string;
    cleanup: CleanupRegistry;
}): Promise<SbCrmShiftQueueDataset> {
    const env = requireDualContractorApiEnv();
    const apiUrl = env.ADMIN_API_URL;
    const ordersApi = new OrdersApi(apiUrl);
    const shiftsApi = new ShiftsApi(apiUrl);
    const securityApi = new CompanySecurityApi(apiUrl);
    const contractorsApi = new ContractorsApi(apiUrl);
    const queueApi = new ShiftQueueApi(apiUrl);
    const authApi = new ToworkAuthApi(apiUrl);

    const actorA = await contractorsApi.ensureContractorSession(
        env.DS_CONTRACTOR_1_PHONE,
        env.DS_CONTRACTOR_1_OTP,
        options.cleanup
    );
    const hrProfile = await ordersApi.getHrProfile();
    const companyId = hrProfile.company.id;
    const snapshot = await securityApi.snapshotCompanySecurity(companyId);
    options.cleanup.register(`restore company ${companyId} security snapshot`, async () => {
        await securityApi.restoreCompanySecurity(companyId, snapshot);
    });

    const uid = `${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
    await securityApi.updateCompanySecurity(companyId, {
        is_security_check_required: true,
        security_name: `AQA SB ${uid}`,
        security_contact: '+380671234567',
    });

    await contractorsApi.deleteByPhoneIfExists(env.DS_CONTRACTOR_2_PHONE);
    const categories = await contractorsApi.getLeafCategories();
    const category = requireDefined(categories[0], 'Expected at least 1 leaf category for SB queue setup');
    const generated = generateContractorData({ cityDesired: 'Київ' });
    const [firstName, ...restName] = generated.fullName.split(' ');

    const { contractor: freshContractor } = await contractorsApi.createViaCrm({
        phone: env.DS_CONTRACTOR_2_PHONE,
        first_name: firstName,
        last_name: restName.join(' ') || 'Автотест',
        city_desired: 'Київ',
        categories: [category.id],
    });
    options.cleanup.register(`delete fresh SB contractor ${freshContractor.id}`, async () => {
        await contractorsApi.deleteContractor(freshContractor.id);
    });
    const freshAuth = await authApi.loginContractorWithOtp(env.DS_CONTRACTOR_2_PHONE, env.DS_CONTRACTOR_2_OTP);
    const freshB: ContractorActor = {
        token: freshAuth.token,
        contractorId: String(freshContractor.id),
        phone: env.DS_CONTRACTOR_2_PHONE,
    };

    const sbOrderName = `CRMQUEUE-SB-${options.testId}-${uid}`;
    const slot61h = buildKyivShiftOrderTime(61);
    const slot65h = buildKyivShiftOrderTime(65);

    const { order: sbOrder } = await ordersApi.createVacancyAsHr({
        categoryId: category.id,
        categoryName: category.name,
        testId: sbOrderName,
        extraPayloadFields: {
            name: sbOrderName,
            order_time: [slot61h.orderTimeEntry, slot65h.orderTimeEntry],
        },
    });
    options.cleanup.register(`cleanup Q-SB order ${sbOrder.id}`, async () => {
        await ordersApi.cleanupOrderAsCrm(sbOrder.id);
    });
    await ordersApi.changeOrderStatusAsCrm(sbOrder.id, 'active', true);

    const sbShifts = [...(await queueApi.getCrmV1OrderShiftsWithAccepted(sbOrder.id, { actor: 'agent' }))].sort(
        (a, b) => new Date(a.date_start).getTime() - new Date(b.date_start).getTime()
    );
    expect(sbShifts, `Expected 2 SB shifts on order ${sbOrder.id}`).toHaveLength(2);
    const [confirmShift, rejectShift] = sbShifts;

    const csAConfirmId = await shiftsApi.applyToShiftAsContractor(actorA.token, confirmShift.id, sbOrder.id);
    await shiftsApi.resolveSecurityCheckIfNeeded(actorA.token, csAConfirmId);
    const csBConfirmId = await shiftsApi.applyToShiftAsContractor(freshB.token, confirmShift.id, sbOrder.id);
    expect((await shiftsApi.getContractorShiftDetail(freshB.token, csBConfirmId)).status).toBe('security_check');

    const csARejectId = await shiftsApi.applyToShiftAsContractor(actorA.token, rejectShift.id, sbOrder.id);
    await shiftsApi.resolveSecurityCheckIfNeeded(actorA.token, csARejectId);
    const csBRejectId = await shiftsApi.applyToShiftAsContractor(freshB.token, rejectShift.id, sbOrder.id);
    expect((await shiftsApi.getContractorShiftDetail(freshB.token, csBRejectId)).status).toBe('security_check');

    await pollUntil(
        async () => {
            const q = await queueApi.getCrmShiftQueue(sbOrder.id, { actor: 'agent' });
            return q.length === 2 ? q : null;
        },
        { timeoutMs: 15_000, intervalMs: 300, description: `Q-SB (${sbOrder.id}) shift-queue length === 2` }
    );

    return {
        companyId,
        sbOrderId: sbOrder.id,
        sbOrderName,
        sbConfirmShiftId: confirmShift.id,
        sbRejectShiftId: rejectShift.id,
        csAConfirmId,
        csBConfirmId,
        csARejectId,
        csBRejectId,
        actorA: { ...actorA, phone: env.DS_CONTRACTOR_1_PHONE },
        freshB,
    };
}

/**
 * Seeds D5 (Q-PAST): creates future shift -> A & B apply -> updates shift window to [now-5m, now+2h].
 */
export async function seedPastCrmShiftQueueDataset(options: {
    testId: string;
    cleanup: CleanupRegistry;
    dayOffset?: number;
    actors?: Awaited<ReturnType<typeof ensureDualCrmQueueActors>>;
}): Promise<PastCrmShiftQueueDataset> {
    const actors = options.actors ?? (await ensureDualCrmQueueActors(options.cleanup));
    const ordersApi = new OrdersApi();
    const shiftsApi = new ShiftsApi();
    const queueApi = new ShiftQueueApi();

    const dateStr = getKyivDateOffset(options.dayOffset ?? 6);
    const orderName = `CRMQUEUE-PAST-${options.testId}-${Date.now().toString(36).toUpperCase()}`;

    const { order } = await ordersApi.createVacancyAsHr({
        categoryId: actors.categoryId,
        categoryName: actors.categoryName,
        testId: orderName,
        explicitSchedule: { dateStr, startTime: '10:00', endTime: '14:00' },
        amount: 1,
        hourlyRate: '220',
        extraPayloadFields: {
            name: orderName,
            is_security_check_required: false,
        },
    });
    options.cleanup.register(`cleanup Q-PAST order ${order.id}`, async () => {
        await ordersApi.cleanupOrderAsCrm(order.id);
    });
    await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

    const shifts = await queueApi.getCrmV1OrderShiftsWithAccepted(order.id, { actor: 'agent' });
    const shift = requireDefined(shifts[0], `Shift missing on past order ${order.id}`);

    const csAId = await shiftsApi.applyToShiftAsContractor(actors.actorA.token, shift.id, order.id);
    const csBId = await shiftsApi.applyToShiftAsContractor(actors.actorB.token, shift.id, order.id);

    const nowMs = Date.now();
    await ordersApi.updateShiftTimesAsCrm(
        order.id,
        shift.id,
        new Date(nowMs - 5 * 60_000).toISOString(),
        new Date(nowMs + 2 * 3600_000).toISOString()
    );

    return { orderId: order.id, shiftId: shift.id, csAId, csBId };
}

/**
 * Finds an existing active order owned by a DIFFERENT company than the configured HR (D6).
 * Handles both string and `{ id }` shapes for `client`. Fails loudly if none exists.
 */
export async function findCrossTenantActiveOrderId(): Promise<{ orderId: string; shiftId: string }> {
    const ordersApi = new OrdersApi();
    const queueApi = new ShiftQueueApi();
    const hrProfile = await ordersApi.getHrProfile();
    const hrCompanyId = hrProfile.company.id;

    const orderClientRefSchema = z.looseObject({
        client: z
            .union([z.string(), z.looseObject({ id: z.string() })])
            .nullable()
            .optional(),
    });

    const orders = await ordersApi.listCrmOrders({ status: 'active', limit: 100 });
    const foreignOrder = orders.find((o) => {
        const parsed = orderClientRefSchema.safeParse(o);
        if (!parsed.success) return false;
        const rawClient = parsed.data.client;
        const clientId = typeof rawClient === 'string' ? rawClient : rawClient?.id;
        return Boolean(clientId && clientId !== hrCompanyId);
    });
    const picked = requireDefined(
        foreignOrder,
        `Expected at least 1 active cross-tenant order (client !== ${hrCompanyId}) on TEST_ENV=${getEnv().TEST_ENV}`
    );

    const shifts = await queueApi.getCrmV1OrderShiftsWithAccepted(picked.id, { actor: 'agent' });
    const shift = requireDefined(shifts[0], `Expected at least 1 shift on cross-tenant order ${picked.id}`);
    return { orderId: picked.id, shiftId: shift.id };
}
