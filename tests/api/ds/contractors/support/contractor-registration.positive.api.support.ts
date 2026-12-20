import { getEnv } from '@config/env.js';
import { expect } from '@shared/fixtures/apiTest.js';

export function getContractor3Phone(): string {
    const env = getEnv();
    if (!env.DS_CONTRACTOR_1_PHONE) {
        throw new Error(`Missing DS_CONTRACTOR_1_PHONE in .env.${env.TEST_ENV}`);
    }
    return env.DS_CONTRACTOR_1_PHONE;
}

export function assertPersistedCategories(
    categories: Array<string | { id: string }> | undefined,
    expectedIds: string[]
): void {
    expect(categories, 'Expected persisted categories to be returned (not undefined)').toBeDefined();
    expect(Array.isArray(categories), 'Expected categories to be an array').toBe(true);
    const list = categories!;
    expect(list.length, 'Expected persisted categories not to be empty').toBeGreaterThanOrEqual(expectedIds.length);
    const persistedIds = list.map((c) => (typeof c === 'string' ? c : c.id));
    for (const id of expectedIds) {
        expect(persistedIds).toContain(id);
    }
}
