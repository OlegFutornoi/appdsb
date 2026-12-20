export function day(format: Intl.DateTimeFormat, today: number, offset: number) {
    return format.format(new Date(today + offset * 86400000));
}
