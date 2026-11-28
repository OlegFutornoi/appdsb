import { faker } from '@faker-js/faker';

const UKRAINIAN_FIRST_NAMES = [
    'Олександр',
    'Максим',
    'Дмитро',
    'Андрій',
    'Артем',
    'Іван',
    'Олена',
    'Ірина',
    'Марія',
    'Анна',
];
const UKRAINIAN_LAST_NAMES = [
    'Коваленко',
    'Бондаренко',
    'Ткаченко',
    'Кравченко',
    'Олійник',
    'Шевчук',
    'Мельник',
    'Мороз',
];
const UKRAINIAN_CITIES = ['Київ', 'Львів', 'Дніпро', 'Одеса', 'Харків'];

export interface GeneratedContractorData {
    firstName: string;
    lastName: string;
    fullName: string;
    cityDesired: string;
    gender: 'male' | 'female';
}

/**
 * Generates realistic Ukrainian contractor profile data using @faker-js/faker
 * for registration E2E and API tests.
 */
export function generateContractorData(overrides?: Partial<GeneratedContractorData>): GeneratedContractorData {
    const firstName = overrides?.firstName ?? faker.helpers.arrayElement(UKRAINIAN_FIRST_NAMES);
    const lastName = overrides?.lastName ?? `${faker.helpers.arrayElement(UKRAINIAN_LAST_NAMES)}QA`;
    const fullName = overrides?.fullName ?? `${firstName} ${lastName}`;
    const cityDesired = overrides?.cityDesired ?? faker.helpers.arrayElement(UKRAINIAN_CITIES);
    const gender = overrides?.gender ?? faker.helpers.arrayElement(['male', 'female'] as const);

    return { firstName, lastName, fullName, cityDesired, gender };
}

/**
 * Generates a synthetic phone in the reserved non-production test prefix (+38077xxxxxxx)
 * for isolated negative/security probes. Never pass synthetic phones to /otp/request/.
 */
export function generateSyntheticPhone(): string {
    const suffix = faker.string.numeric(7);
    return `+38077${suffix}`;
}
