export function formatPlannedDuration(startUtc: Date, endUtc: Date): string {
    const totalSeconds = Math.max(60, Math.round((endUtc.getTime() - startUtc.getTime()) / 1000));
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
