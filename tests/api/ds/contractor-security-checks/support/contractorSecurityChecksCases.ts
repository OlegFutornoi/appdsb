import type { ContractorSecurityChecksApi, SecurityChecksActor } from '@shared/api/ds/contractorSecurityChecksApi.js';
import type { ContractorSecurityCheckStatus } from '@shared/api/ds/schemas/contractorSecurityChecks.schema.js';
import type { HttpResponse } from '@shared/api/httpClient.js';

export const CSB_NIL_UUID = '00000000-0000-0000-0000-000000000000';

export const CSB_STATUS_TRANSITIONS: readonly ContractorSecurityCheckStatus[] = ['passed', 'failed', 'passed'] as const;

export interface CsbInvalidPostCase {
    readonly id: string;
    readonly label: string;
    readonly buildBody: (companyId: string) => Record<string, unknown>;
    readonly expectedStatuses: readonly number[];
}

export const CSB_INVALID_POST_CASES: readonly CsbInvalidPostCase[] = [
    {
        id: 'missing-status',
        label: 'missing required status',
        buildBody: (companyId) => ({ client: companyId }),
        expectedStatuses: [400],
    },
    {
        id: 'invalid-status-enum',
        label: 'invalid status enum value',
        buildBody: (companyId) => ({ client: companyId, status: 'approved' }),
        expectedStatuses: [400],
    },
    {
        id: 'missing-client',
        label: 'missing required client',
        buildBody: () => ({ status: 'passed' }),
        expectedStatuses: [400],
    },
    {
        id: 'invalid-client-uuid',
        label: 'malformed client UUID',
        buildBody: () => ({ client: 'not-a-uuid', status: 'passed' }),
        expectedStatuses: [400],
    },
    {
        id: 'nonexistent-client-uuid',
        label: 'non-existent client UUID',
        buildBody: () => ({ client: CSB_NIL_UUID, status: 'passed' }),
        expectedStatuses: [400],
    },
    {
        id: 'invalid-check-date-format',
        label: 'invalid check_date format (DD.MM.YYYY)',
        buildBody: (companyId) => ({ client: companyId, status: 'passed', check_date: '31.12.2026' }),
        expectedStatuses: [400],
    },
    {
        id: 'invalid-check-date-calendar',
        label: 'impossible calendar date (2026-02-30)',
        buildBody: (companyId) => ({ client: companyId, status: 'passed', check_date: '2026-02-30' }),
        expectedStatuses: [400],
    },
] as const;

export interface CsbInvalidPatchCase {
    readonly id: string;
    readonly label: string;
    readonly overrideContractorId?: string;
    readonly overrideCheckId?: string;
    readonly body: Record<string, unknown>;
    readonly expectedStatuses: readonly number[];
}

export const CSB_INVALID_PATCH_CASES: readonly CsbInvalidPatchCase[] = [
    {
        id: 'invalid-status-enum',
        label: 'invalid status enum on PATCH',
        body: { status: 'unknown_status' },
        expectedStatuses: [400],
    },
    {
        id: 'empty-status-string',
        label: 'empty status string on PATCH',
        body: { status: '' },
        expectedStatuses: [400],
    },
    {
        id: 'invalid-check-date-format',
        label: 'invalid check_date format on PATCH',
        body: { check_date: '2026/13/45' },
        expectedStatuses: [400],
    },
    {
        id: 'unknown-check-id',
        label: 'non-existent check_id UUID -> 404',
        overrideCheckId: CSB_NIL_UUID,
        body: { status: 'passed' },
        expectedStatuses: [404],
    },
    {
        id: 'unknown-contractor-id',
        label: 'non-existent contractor_id UUID -> 404',
        overrideContractorId: CSB_NIL_UUID,
        body: { status: 'passed' },
        expectedStatuses: [404],
    },
] as const;

export interface CsbRbacCase {
    readonly id: string;
    readonly actor: SecurityChecksActor;
    readonly method: 'GET' | 'POST' | 'PATCH';
    readonly expectedStatus: number;
}

export const CSB_RBAC_CASES: readonly CsbRbacCase[] = [
    { id: 'anon-get', actor: 'anon', method: 'GET', expectedStatus: 401 },
    { id: 'anon-post', actor: 'anon', method: 'POST', expectedStatus: 401 },
    { id: 'anon-patch', actor: 'anon', method: 'PATCH', expectedStatus: 401 },
    { id: 'contractor-get', actor: 'contractor', method: 'GET', expectedStatus: 403 },
    { id: 'contractor-post', actor: 'contractor', method: 'POST', expectedStatus: 403 },
    { id: 'contractor-patch', actor: 'contractor', method: 'PATCH', expectedStatus: 403 },
    { id: 'hr-get', actor: 'hr', method: 'GET', expectedStatus: 403 },
    { id: 'hr-post', actor: 'hr', method: 'POST', expectedStatus: 403 },
    { id: 'hr-patch', actor: 'hr', method: 'PATCH', expectedStatus: 403 },
] as const;

export function getKyivTodayIsoDate(): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date());
}

export function getKyivOffsetIsoDate(daysOffset: number): string {
    const dt = new Date(Date.now() + daysOffset * 24 * 60 * 60 * 1000);
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(dt);
}

export async function executeCsbRbacCase(
    csbApi: ContractorSecurityChecksApi,
    rbacCase: CsbRbacCase,
    params: {
        contractorId: string;
        companyId: string;
        checkId: string;
        contractorToken: string;
    }
): Promise<HttpResponse<unknown>> {
    const actorOpts =
        rbacCase.actor === 'contractor'
            ? { actor: rbacCase.actor, token: params.contractorToken }
            : { actor: rbacCase.actor };
    if (rbacCase.method === 'GET') {
        return csbApi.listRaw(params.contractorId, actorOpts);
    }
    if (rbacCase.method === 'POST') {
        return csbApi.createRaw(params.contractorId, { client: params.companyId, status: 'passed' }, actorOpts);
    }
    return csbApi.patchRaw(params.contractorId, params.checkId, { status: 'passed' }, actorOpts);
}
