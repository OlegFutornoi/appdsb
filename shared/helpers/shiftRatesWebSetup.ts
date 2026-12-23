import { z } from 'zod';
import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { getKyivDateOffset } from '@shared/helpers/feedCalendarCases.js';
import {
    D1_MIXED_SHIFTS,
    D2_SINGLE_RATE_SHIFTS,
    D3_SAME_TIME_DIFF_RATE_SHIFTS,
    D5_PREMODERATION_SHIFTS,
    type ShiftRateTimeWindow,
} from '@shared/helpers/shiftRatesWebCases.js';

const moneySchema = z.string().regex(/^\d+\.\d{2}$/);

export const persistedShiftRateSchema = z.looseObject({
    id: z.string().uuid(),
    date_start: z.string(),
    date_end: z.string(),
    shift_cost: moneySchema,
    cost_template: z.looseObject({
        template_cost: moneySchema,
    }),
    is_night: z.boolean(),
    count_employees: z.number().int().nonnegative(),
});

export const persistedShiftRateOrderSchema = z.looseObject({
    id: z.string().uuid(),
    form_number: z.string().optional(),
    name: z.string().optional(),
    status: z.string().optional(),
    hourly_rate: moneySchema,
    shifts: z.array(persistedShiftRateSchema).min(1),
});

export type PersistedShiftRateOrder = z.infer<typeof persistedShiftRateOrderSchema>;

export interface SeededShiftRateOrder {
    id: string;
    formNumber: string;
    name: string;
    hourlyRate: string;
    status: 'active' | 'moderation';
    shifts: Array<{
        id: string;
        dateStart: string;
        dateEnd: string;
        shiftCost: string;
        effectiveRate: string;
        isNight: boolean;
        countEmployees: number;
    }>;
}

export interface SeedShiftRateSpec {
    start: string;
    end: string;
    rate?: number | null;
    dayOffset: number;
    amount?: number;
}

export class ShiftRatesWebSetup {
    readonly orders: OrdersApi;
    readonly contractors: ContractorsApi;
    readonly cleanup = new CleanupRegistry();
    private readonly trackedIds = new Set<string>();
    private cachedCategory: { id: string; name: string } | null = null;
    private cachedCompanyId: string | null = null;

    constructor(apiUrl?: string) {
        const env = getEnv();
        if (env.TEST_ENV !== 'dev') {
            throw new Error(`Task #23603 mutating web setup runs on dev only (got TEST_ENV=${env.TEST_ENV})`);
        }
        const resolvedUrl = apiUrl ?? env.ADMIN_API_URL;
        this.orders = new OrdersApi(resolvedUrl);
        this.contractors = new ContractorsApi(resolvedUrl);
    }

    trackOrder(orderId: string): void {
        if (this.trackedIds.has(orderId)) return;
        this.trackedIds.add(orderId);
        this.cleanup.register(`cleanup #23603 order ${orderId}`, async () => {
            await this.orders.cleanupOrderAsCrm(orderId);
        });
    }

    async cleanupAll(): Promise<void> {
        await this.cleanup.runAll();
    }

    private async ensureSeedContext(): Promise<{ category: { id: string; name: string }; companyId: string }> {
        if (!this.cachedCategory) {
            const category = (await this.contractors.getLeafCategories())[0];
            if (!category) throw new Error('No leaf category found for #23603 seeding');
            this.cachedCategory = { id: category.id, name: category.name };
        }
        if (!this.cachedCompanyId) {
            const hr = await this.orders.getHrProfile();
            this.cachedCompanyId = hr.company.id;
        }
        return { category: this.cachedCategory, companyId: this.cachedCompanyId };
    }

    async seedOrder(options: {
        label: string;
        runToken: string;
        hourlyRate: number;
        shifts: readonly SeedShiftRateSpec[];
        status: 'active' | 'moderation';
    }): Promise<SeededShiftRateOrder> {
        const { category, companyId } = await this.ensureSeedContext();
        const orderName = `AqaSR ${options.runToken} ${options.label}`;
        const periods = new Map<string, { shift_period: [string, string]; shifts: Record<string, unknown>[] }>();

        for (const shift of options.shifts) {
            const date = getKyivDateOffset(shift.dayOffset);
            const key = `${date}/${date}`;
            const period = periods.get(key) ?? { shift_period: [date, date], shifts: [] };
            const shiftPayload: Record<string, unknown> = {
                start: shift.start,
                end: shift.end,
                amount: shift.amount ?? 2,
            };
            if (shift.rate !== undefined && shift.rate !== null) {
                shiftPayload.hourly_rate = String(shift.rate);
            }
            period.shifts.push(shiftPayload);
            periods.set(key, period);
        }

        const response = await this.orders.createExternalOrderRaw(
            {
                client: companyId,
                category: category.id,
                name: orderName,
                short_description: `AQATEST 23603 ${options.runToken} ${options.label}`,
                job_responsibilities: 'AQATEST 23603 shift rates responsibilities',
                age_from: 18,
                age_to: 60,
                hourly_rate: String(options.hourlyRate),
                is_open: true,
                addresses: [{ city: 'Київ', street: 'Хрещатик', house_number: '1' }],
                is_lunch_paid: false,
                lunch_duration: 0,
                is_security_check_required: false,
                order_time: [...periods.values()],
            },
            'hr'
        );

        if (response.status !== 201) {
            throw new Error(
                `Failed to seed #23603 order (${options.label}): HTTP ${response.status} ${JSON.stringify(response.data)}`
            );
        }

        const created = z.object({ id: z.string().uuid() }).parse(response.data);
        this.trackOrder(created.id);

        if (options.status === 'active') {
            await this.orders.changeOrderStatusAsCrm(created.id, 'active', true);
        }

        const crmDetail = await this.orders.getCrmOrderDetail(created.id);
        const persisted = await this.readPersistedOrder(created.id);

        return {
            id: created.id,
            formNumber: crmDetail.form_number,
            name: orderName,
            hourlyRate: persisted.hourly_rate,
            status: options.status,
            shifts: persisted.shifts.map((s) => ({
                id: s.id,
                dateStart: s.date_start,
                dateEnd: s.date_end,
                shiftCost: s.shift_cost,
                effectiveRate: s.cost_template.template_cost,
                isNight: s.is_night,
                countEmployees: s.count_employees,
            })),
        };
    }

    async readPersistedOrder(orderId: string): Promise<PersistedShiftRateOrder> {
        const raw = await this.orders.getOrderAsHr(orderId);
        const parsed = persistedShiftRateOrderSchema.parse(raw);
        parsed.shifts.sort((a, b) => a.date_start.localeCompare(b.date_start));
        return parsed;
    }

    private toSpecs(windows: readonly ShiftRateTimeWindow[]): SeedShiftRateSpec[] {
        return windows.map((w, idx) => ({
            start: w.start,
            end: w.end,
            rate: w.rate,
            dayOffset: w.dayOffset ?? 10 + idx,
        }));
    }

    async seedD1MixedActive(runToken: string): Promise<SeededShiftRateOrder> {
        return this.seedOrder({
            label: 'D1',
            runToken,
            hourlyRate: 201,
            shifts: this.toSpecs(D1_MIXED_SHIFTS),
            status: 'active',
        });
    }

    async seedD2SingleRateActive(runToken: string): Promise<SeededShiftRateOrder> {
        return this.seedOrder({
            label: 'D2',
            runToken,
            hourlyRate: 250,
            shifts: this.toSpecs(D2_SINGLE_RATE_SHIFTS),
            status: 'active',
        });
    }

    async seedD3SameTimeDiffRateActive(runToken: string): Promise<SeededShiftRateOrder> {
        return this.seedOrder({
            label: 'D3',
            runToken,
            hourlyRate: 210,
            shifts: this.toSpecs(D3_SAME_TIME_DIFF_RATE_SHIFTS),
            status: 'active',
        });
    }

    async seedD4ZeroShiftCostActive(runToken: string): Promise<SeededShiftRateOrder> {
        return this.seedOrder({
            label: 'D4',
            runToken,
            hourlyRate: 275,
            shifts: [{ start: '08:00', end: '16:00', rate: 0, dayOffset: 10 }],
            status: 'active',
        });
    }

    async seedD5PremoderationMultiRate(runToken: string): Promise<SeededShiftRateOrder> {
        return this.seedOrder({
            label: 'D5',
            runToken,
            hourlyRate: 180,
            shifts: this.toSpecs(D5_PREMODERATION_SHIFTS),
            status: 'moderation',
        });
    }
}
