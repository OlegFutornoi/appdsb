import { buildKyivShiftOrderTime } from '@shared/helpers/securityCheckCases.js';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import type { OrderSecurityShiftItem } from '@shared/api/ds/schemas/companySecurity.schema.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { generateContractorData } from '@shared/helpers/contractorDataFactory.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';

export function requireContractorCredentials(slot: 1 | 2): { phone: string; otp: string } {
    const env = getEnv();
    const phone = slot === 1 ? env.DS_CONTRACTOR_1_PHONE : env.DS_CONTRACTOR_2_PHONE;
    const otp = slot === 1 ? env.DS_CONTRACTOR_1_OTP : env.DS_CONTRACTOR_2_OTP;
    return {
        phone: requireDefined(phone, `Missing DS_CONTRACTOR_${slot}_PHONE`),
        otp: requireDefined(otp, `Missing DS_CONTRACTOR_${slot}_OTP`),
    };
}

export function sortShiftsByStart(shifts: readonly OrderSecurityShiftItem[]): OrderSecurityShiftItem[] {
    return [...shifts].sort((a, b) => new Date(a.date_start).getTime() - new Date(b.date_start).getTime());
}

export async function seedFreshUnverifiedContractor(
    contractorsApi: ContractorsApi,
    authApi: ToworkAuthApi,
    cleanup: CleanupRegistry,
    slot: 1 | 2
): Promise<{ token: string; contractorId: string; categoryId: string; categoryName: string }> {
    const { phone, otp } = requireContractorCredentials(slot);
    await contractorsApi.deleteByPhoneIfExists(phone);
    const categories = await contractorsApi.getRandomLeafCategories(1);
    const category = requireDefined(categories[0], 'Expected at least 1 leaf category');
    const generated = generateContractorData({ cityDesired: 'Київ' });
    const [firstName, ...restName] = generated.fullName.split(' ');
    const { contractor } = await contractorsApi.createViaCrm({
        phone,
        first_name: firstName,
        last_name: restName.join(' ') || 'Автотест',
        city_desired: 'Київ',
        categories: [category.id],
    });
    cleanup.register(`delete temporary contractor ${contractor.id}`, async () => {
        await contractorsApi.deleteContractor(contractor.id);
    });
    const { token } = await authApi.loginContractorWithOtp(phone, otp);
    return { token, contractorId: contractor.id, categoryId: category.id, categoryName: category.name };
}

function buildKyivShiftAt(start: Date): ReturnType<typeof buildKyivShiftOrderTime> {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    }).formatToParts(start);
    const value = (type: string): string => parts.find((part) => part.type === type)?.value ?? '00';
    const date = `${value('year')}-${value('month')}-${value('day')}`;
    const time = `${value('hour')}:${value('minute')}`;
    return {
        dateStr: date,
        startTime: time,
        endTime: '23:55',
        orderTimeEntry: {
            shift_period: [date, date],
            shifts: [{ start: time, end: '23:55', amount: 1 }],
            hourly_rate: '200',
        },
    };
}

export function buildWeekendReferenceShifts() {
    const kyivWeekday = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Kyiv', weekday: 'short' });
    const hourMs = 60 * 60 * 1000;
    const reference = new Date();
    const day = kyivWeekday.format(reference);
    if (day !== 'Sat' && day !== 'Sun') {
        throw new Error(`Weekend verification requires Saturday or Sunday in Kyiv, got ${day}`);
    }

    const monday = new Date(Math.floor(reference.getTime() / hourMs) * hourMs);
    while (kyivWeekday.format(monday) !== 'Mon') {
        monday.setTime(monday.getTime() + hourMs);
    }
    return [-1, 0, 1].map((minutesFromCutoff) => {
        const start = new Date(monday.getTime() + 60 * hourMs + minutesFromCutoff * 60_000);
        return { ...buildKyivShiftAt(start), startUtc: start.toISOString() };
    });
}
