/**
 * Returns today's calendar date in `Europe/Kyiv` timezone formatted as `YYYY-MM-DD`.
 */
export function getKyivTodayIsoDate(): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date());
}

/**
 * Returns a calendar date offset by `daysOffset` from now in `Europe/Kyiv` timezone as `YYYY-MM-DD`.
 */
export function getKyivOffsetIsoDate(daysOffset: number): string {
    const dt = new Date(Date.now() + daysOffset * 24 * 60 * 60 * 1000);
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(dt);
}

/**
 * Converts ISO date `YYYY-MM-DD` to Ant Design DatePicker input format `DD/MM/YYYY`.
 */
export function isoToUiDate(isoDate: string): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
        throw new Error(`Invalid ISO date "${isoDate}", expected YYYY-MM-DD`);
    }
    const [year, month, day] = isoDate.split('-');
    return `${day}/${month}/${year}`;
}

/**
 * Converts ISO date `YYYY-MM-DD` to card display format `DD.MM.YYYY`.
 */
export function formatUiDisplayDate(isoDate: string): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
        throw new Error(`Invalid ISO date "${isoDate}", expected YYYY-MM-DD`);
    }
    const [year, month, day] = isoDate.split('-');
    return `${day}.${month}.${year}`;
}
