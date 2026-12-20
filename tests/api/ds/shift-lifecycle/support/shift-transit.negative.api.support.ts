import { HttpClient } from '@shared/api/httpClient.js';

export function transit(client: HttpClient, csId: string, cHeaders: { Authorization: string }, trigger: string) {
    return client.post<unknown>(`/v1/orders/contractor/shifts/${csId}/transit/`, { trigger }, { headers: cHeaders });
}
