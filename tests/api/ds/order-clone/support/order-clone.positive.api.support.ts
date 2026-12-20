export function getShiftsCount(shifts: unknown): number {
    return Array.isArray(shifts) ? shifts.length : 0;
}

export function getCompanyId(client: unknown): string | undefined {
    if (typeof client === 'string') return client;
    if (client && typeof client === 'object' && 'id' in client && typeof client.id === 'string') {
        return client.id;
    }
    return undefined;
}

export function getCategoryId(category: unknown): string | undefined {
    if (typeof category === 'string') return category;
    if (category && typeof category === 'object' && 'id' in category && typeof category.id === 'string') {
        return category.id;
    }
    return undefined;
}

export function getAddressesSignature(addresses: unknown): string[] {
    if (!Array.isArray(addresses)) return [];
    return addresses
        .map((addr) => {
            if (!addr || typeof addr !== 'object') return '';
            const a = addr as { city?: string; street?: string; house_number?: string };
            return `${a.city ?? ''}|${a.street ?? ''}|${a.house_number ?? ''}`;
        })
        .sort();
}
