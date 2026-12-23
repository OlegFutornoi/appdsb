import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { HttpClient, maskSensitive } from '@shared/api/httpClient.js';

export const PUSH_23739_CITY = 'Миколаїв';
export const PUSH_23739_STREET = 'Соборна';
export const PUSH_23739_HOUSE = '1';
export const PUSH_23739_HOURLY_RATE = '1';
export const PUSH_23739_WAIT_TIMEOUT_MS = 25_000;

export const PUSH_KEYWORDS = {
    row20AssignedShift: [
        'спеціально для вас',
        'підібрали зміну',
        'під ваш досвід',
        'перевірте деталі й не пропустіть',
        'assigned_shift',
    ],
    row21FirstFinishedShift: [
        'чудова робота',
        'впоралися з першим',
        'першим завданням',
        'готові до нових',
        'залишайтесь з нами',
        'first_finished_shift',
    ],
    row22ShiftConfirmed: ['все добре', 'зміну зараховано', 'чекайте на оплату', 'гроші надійдуть', 'shift_confirmed'],
    row4DocsVerified: ['документи верифіковано', 'verified_document', 'docs_verified'],
    row5ContractReady: [
        'ваш договір готовий',
        'підписати в один дотик',
        'прямо із застосунку',
        'ready_for_sign_service_contract',
    ],
} as const;

export interface SyntheticPassportResult {
    uploadDocStatus: number;
    uploadDocError?: string;
    saveStatus: number;
    saveData: unknown;
    verifyStatus: number;
    verifyData: unknown;
    verifyError?: string;
}

/**
 * Updates the synthetic contractor profile via CRM API so it matches Mykolaiv order criteria
 * (`city_desired: 'Миколаїв'`) and satisfies passport verification (`middle_name`).
 */
export async function prepareSyntheticContractorViaCrm(contractorId: string): Promise<void> {
    const env = getEnv();
    const apiUrl = env.ADMIN_API_URL;
    if (!apiUrl) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    const authApi = new ToworkAuthApi(apiUrl);
    const agentAuth = authApi.createRoleAuthManager('agent');
    const headers = await agentAuth.getAuthHeader();
    const client = new HttpClient(apiUrl);

    const res = await client.patch<unknown>(
        `/v1/users/crm/contractors/${contractorId}/`,
        {
            middle_name: 'Тестович',
            city_desired: PUSH_23739_CITY,
            date_of_birth: '1995-05-15',
            gender: 'male',
        },
        { headers }
    );
    if (!res.ok) {
        throw new Error(
            `PATCH /v1/users/crm/contractors/${contractorId}/ failed (${res.status}): ${JSON.stringify(maskSensitive(res.data)).slice(0, 500)}`
        );
    }
}

/** 1x1 transparent PNG used solely to transition a synthetic test contractor to SEND_DOCUMENT via API. */
const MINIMAL_PNG_BASE64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

/**
 * Uploads a tiny synthetic PNG document for the authenticated contractor so backend status
 * transitions to `SEND_DOCUMENT` before CRM passport verification.
 */
export async function uploadSyntheticContractorDocument(
    contractorToken: string
): Promise<{ status: number; error?: string }> {
    const env = getEnv();
    const apiUrl = env.ADMIN_API_URL;
    if (!apiUrl) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    const url = `${apiUrl.replace(/\/+$/, '')}/v1/users/contractor/documents/`;
    const form = new FormData();
    const pngBytes = Buffer.from(MINIMAL_PNG_BASE64, 'base64');
    form.append('files', new Blob([pngBytes], { type: 'image/png' }), 'aqatest-passport.png');
    form.append('description', 'AQATEST #23739 synthetic doc');

    const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${contractorToken}` },
        body: form,
        signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
        const text = await res.text().catch(() => '');
        return { status: res.status, error: text.slice(0, 400) };
    }
    return { status: res.status };
}

/**
 * Generates a syntactically valid Ukrainian tax number (10 digits) for synthetic test runs.
 */
function buildSyntheticTaxNumber(): string {
    const base = String(Math.floor(100_000_000 + (Date.now() % 899_999_999))).slice(0, 9);
    const weights = [-1, 5, 7, 9, 4, 6, 10, 5, 7];
    let sum = 0;
    for (let i = 0; i < 9; i++) {
        sum += Number(base[i]) * weights[i];
    }
    const check = ((sum % 11) + 11) % 11;
    return `${base}${check === 10 ? 0 : check}`;
}

/**
 * Uploads a synthetic document (moving contractor to SEND_DOCUMENT), saves synthetic ID-card
 * passport data, and triggers CRM verification
 * (`POST /v1/users/contractor/documents/` -> `POST /v1/users/contractor/{id}/passport/` -> `/verify/`).
 */
export async function saveAndVerifySyntheticPassport(
    contractorId: string,
    contractorToken: string
): Promise<SyntheticPassportResult> {
    const env = getEnv();
    const apiUrl = env.ADMIN_API_URL;
    if (!apiUrl) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }

    const uploadRes = await uploadSyntheticContractorDocument(contractorToken);

    const authApi = new ToworkAuthApi(apiUrl);
    const agentAuth = authApi.createRoleAuthManager('agent');
    const headers = await agentAuth.getAuthHeader();
    const client = new HttpClient(apiUrl);

    const taxNumber = buildSyntheticTaxNumber();
    const uniqueDigits = String(Date.now()).slice(-9).padStart(9, '0');
    const recordDigits = String(Date.now()).slice(-5).padStart(5, '0');

    const passportPayload = {
        passport_type: 'id_card',
        tax_number: taxNumber,
        id_number: uniqueDigits,
        record_number: `19950515-${recordDigits}`,
        issue_date: '2022-05-15',
        expiry_date: '2032-05-15',
        issued_by: '5111',
        place_of_residence: 'м. Миколаїв, вул. Соборна, 1',
    };

    const saveRes = await client.post<unknown>(`/v1/users/contractor/${contractorId}/passport/`, passportPayload, {
        headers,
    });
    if (!saveRes.ok) {
        throw new Error(
            `POST /v1/users/contractor/${contractorId}/passport/ failed (${saveRes.status}): ${JSON.stringify(maskSensitive(saveRes.data)).slice(0, 500)}`
        );
    }

    const verifyRes = await client.post<unknown>(
        `/v1/users/contractor/${contractorId}/passport/verify/`,
        {},
        {
            headers,
        }
    );

    return {
        uploadDocStatus: uploadRes.status,
        uploadDocError: uploadRes.error,
        saveStatus: saveRes.status,
        saveData: maskSensitive(saveRes.data),
        verifyStatus: verifyRes.status,
        verifyData: maskSensitive(verifyRes.data),
        verifyError: verifyRes.ok
            ? undefined
            : `POST /passport/verify/ failed (${verifyRes.status}): ${JSON.stringify(maskSensitive(verifyRes.data)).slice(0, 500)}`,
    };
}

export function matchAnyKeyword(text: string, keywords: readonly string[]): string[] {
    const lower = text.toLowerCase();
    return keywords.filter((kw) => lower.includes(kw.toLowerCase()));
}
