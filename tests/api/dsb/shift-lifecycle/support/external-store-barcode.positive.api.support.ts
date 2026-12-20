export const ALLOWED_EXTERNAL_VACANCIES = ['Приймальник товарів', 'Вантажник (денна / нічна зміна)', 'Двірник'];

/** Use the permit clock anchor when it is >30 min away from now, otherwise the current time. */
export function pickEccStartedAt(deltaMin: number, anchorIso: string, now: Date): string {
    return deltaMin > 30 ? anchorIso : now.toISOString();
}
