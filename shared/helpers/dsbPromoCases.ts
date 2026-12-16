import { deflateRawSync } from 'node:zlib';

export const STORE_PROMO_CAP_LIMIT = 50;
export const PROMO_CAMPAIGN_MAX_LOCATIONS = 100;
export const PROMO_CAMPAIGN_MAX_BADGE_LENGTH = 40;
export const PROMO_NIL_UUID = '00000000-0000-0000-0000-000000000000';

export const STORE_PROMO_CAP_ERROR = 'A tenant may have at most 50 active promo shops in one month.';
export const STORE_PROMO_UI_CAP_ERROR_UK = 'Рекламувати можна не більше 50 локацій на місяць';
export const STORE_PROMO_UI_NO_SHOP_NUMBER_UK = 'у локації не заповнено номер магазину';

export interface StorePromoMonthBvaCase {
    label: string;
    promoMonth: string;
}

export const STORE_PROMO_INVALID_MONTH_CASES: readonly StorePromoMonthBvaCase[] = [
    { label: 'month 13 out of range', promoMonth: '2026-13' },
    { label: 'month 00 out of range', promoMonth: '2026-00' },
    { label: 'slash delimiter', promoMonth: '2026/12' },
    { label: 'alphabetic string', promoMonth: 'not-a-month' },
    { label: 'literal undefined', promoMonth: 'undefined' },
];

export interface StorePromoImportNegativeCase {
    label: string;
    filename: string;
    content: string;
    expectedErrorPattern: RegExp;
}

export function buildStorePromoImportNegativeCases(validShopNumber: string): StorePromoImportNegativeCase[] {
    return [
        {
            label: 'unsupported .txt extension',
            filename: 'promo.txt',
            content: `shop_number,is_active\n${validShopNumber},true\n`,
            expectedErrorPattern: /csv|xlsx/i,
        },
        {
            label: 'missing required shop_number header',
            filename: 'missing-header.csv',
            content: `store_id,is_active\n${validShopNumber},true\n`,
            expectedErrorPattern: /shop_number/i,
        },
        {
            label: 'header-only empty file',
            filename: 'empty-rows.csv',
            content: 'shop_number,is_active\n',
            expectedErrorPattern: /no data rows|empty/i,
        },
        {
            label: 'semicolon delimiter instead of comma',
            filename: 'semicolon.csv',
            content: `shop_number;is_active\n${validShopNumber};true\n`,
            expectedErrorPattern: /shop_number/i,
        },
        {
            label: 'localized Ukrainian is_active ("так")',
            filename: 'uk-bool.csv',
            content: `shop_number,is_active\n${validShopNumber},так\n`,
            expectedErrorPattern: /is_active|invalid/i,
        },
        {
            label: 'mismatched file promo_month column',
            filename: 'wrong-month.csv',
            content: `shop_number,is_active,promo_month\n${validShopNumber},true,2098-01\n`,
            expectedErrorPattern: /promo_month|match/i,
        },
        {
            label: 'duplicate shop_number in CSV',
            filename: 'duplicate.csv',
            content: `shop_number,is_active\n${validShopNumber},true\n${validShopNumber},false\n`,
            expectedErrorPattern: /duplicate|shop_number/i,
        },
        {
            label: 'unknown shop_number rejects cabinet file import',
            filename: 'unknown-shop.csv',
            content: `shop_number,is_active\n${validShopNumber},true\nUNKNOWN_AQA_999999,true\n`,
            expectedErrorPattern: /unknown|not found|UNKNOWN_AQA_999999/i,
        },
    ];
}

export interface PromoCampaignScalarBvaCase {
    label: string;
    expectedErrorKey: string;
    patch: Record<string, unknown>;
}

export function buildPromoCampaignScalarBvaCases(
    todayDate: string,
    pastDate: string,
    futureStart: string,
    futureEnd: string
): PromoCampaignScalarBvaCase[] {
    return [
        { label: 'empty name', expectedErrorKey: 'name', patch: { name: '' } },
        { label: 'name > 255 chars', expectedErrorKey: 'name', patch: { name: 'A'.repeat(256) } },
        { label: 'description > 255 chars', expectedErrorKey: 'description', patch: { description: 'D'.repeat(256) } },
        { label: 'empty badge_text', expectedErrorKey: 'badge_text', patch: { badge_text: '' } },
        { label: 'badge_text > 40 chars (41)', expectedErrorKey: 'badge_text', patch: { badge_text: 'Б'.repeat(41) } },
        { label: 'invalid reward_type enum', expectedErrorKey: 'reward_type', patch: { reward_type: 'free_coffee' } },
        { label: 'zero reward_value', expectedErrorKey: 'reward_value', patch: { reward_value: '0' } },
        { label: 'negative reward_value', expectedErrorKey: 'reward_value', patch: { reward_value: '-10' } },
        { label: 'non-numeric reward_value', expectedErrorKey: 'reward_value', patch: { reward_value: 'abc' } },
        { label: 'malformed date_from', expectedErrorKey: 'date_from', patch: { date_from: '2026/12/31' } },
        {
            label: 'date_from > date_to inverted range',
            expectedErrorKey: 'date_to',
            patch: { date_from: futureEnd, date_to: futureStart },
        },
        {
            label: 'past date_from before today',
            expectedErrorKey: 'date_from',
            patch: { date_from: pastDate, date_to: todayDate },
        },
    ];
}

export const PROMO_SECURITY_FUZZ_CASES: ReadonlyArray<{ label: string; payload: string }> = [
    { label: 'SQLi tautology', payload: "' OR '1'='1' --" },
    { label: 'XSS script tag', payload: '<script>alert(1)</script>' },
    { label: 'XSS img onerror', payload: '<img src=x onerror=alert(1)>' },
    { label: 'Path traversal', payload: '../../../etc/passwd' },
    { label: 'SQL LIKE percent wildcard', payload: '%' },
    { label: 'SQL LIKE underscore wildcard', payload: '_' },
];

export function formatKyivIsoDate(offsetDays = 0, baseDate: Date = new Date()): string {
    const target = new Date(baseDate.getTime() + offsetDays * 86_400_000);
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(target);
    const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
    const month = parts.find((p) => p.type === 'month')?.value ?? '12';
    const day = parts.find((p) => p.type === 'day')?.value ?? '16';
    return `${year}-${month}-${day}`;
}

export function formatKyivPromoMonth(monthOffset = 0, baseDate: Date = new Date()): string {
    const today = formatKyivIsoDate(0, baseDate);
    const [y, m] = today.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + monthOffset, 15));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function getCurrentMonthShiftDate(baseDate: Date = new Date()): string {
    const today = formatKyivIsoDate(0, baseDate);
    const tomorrow = formatKyivIsoDate(1, baseDate);
    return tomorrow.slice(0, 7) === today.slice(0, 7) ? tomorrow : today;
}

function crc32(buf: Buffer): number {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
        crc ^= buf[i];
        for (let j = 0; j < 8; j++) {
            crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
        }
    }
    return (crc ^ 0xffffffff) >>> 0;
}

function createZipBuffer(entries: Array<{ name: string; content: string }>): Buffer {
    const localParts: Buffer[] = [];
    const centralParts: Buffer[] = [];
    let offset = 0;

    for (const entry of entries) {
        const nameBuf = Buffer.from(entry.name, 'utf8');
        const rawBuf = Buffer.from(entry.content, 'utf8');
        const compBuf = deflateRawSync(rawBuf);
        const crc = crc32(rawBuf);

        const localHeader = Buffer.alloc(30);
        localHeader.writeUInt32LE(0x04034b50, 0);
        localHeader.writeUInt16LE(20, 4);
        localHeader.writeUInt16LE(0, 6);
        localHeader.writeUInt16LE(8, 8);
        localHeader.writeUInt16LE(0, 10);
        localHeader.writeUInt16LE(0, 12);
        localHeader.writeUInt32LE(crc, 14);
        localHeader.writeUInt32LE(compBuf.length, 18);
        localHeader.writeUInt32LE(rawBuf.length, 22);
        localHeader.writeUInt16LE(nameBuf.length, 26);
        localHeader.writeUInt16LE(0, 28);
        localParts.push(localHeader, nameBuf, compBuf);

        const centralHeader = Buffer.alloc(46);
        centralHeader.writeUInt32LE(0x02014b50, 0);
        centralHeader.writeUInt16LE(20, 4);
        centralHeader.writeUInt16LE(20, 6);
        centralHeader.writeUInt16LE(0, 8);
        centralHeader.writeUInt16LE(8, 10);
        centralHeader.writeUInt16LE(0, 12);
        centralHeader.writeUInt16LE(0, 14);
        centralHeader.writeUInt32LE(crc, 16);
        centralHeader.writeUInt32LE(compBuf.length, 20);
        centralHeader.writeUInt32LE(rawBuf.length, 24);
        centralHeader.writeUInt16LE(nameBuf.length, 28);
        centralHeader.writeUInt16LE(0, 30);
        centralHeader.writeUInt16LE(0, 32);
        centralHeader.writeUInt16LE(0, 34);
        centralHeader.writeUInt16LE(0, 36);
        centralHeader.writeUInt32LE(0, 38);
        centralHeader.writeUInt32LE(offset, 42);
        centralParts.push(centralHeader, nameBuf);

        offset += localHeader.length + nameBuf.length + compBuf.length;
    }

    const centralDir = Buffer.concat(centralParts);
    const endRecord = Buffer.alloc(22);
    endRecord.writeUInt32LE(0x06054b50, 0);
    endRecord.writeUInt16LE(0, 4);
    endRecord.writeUInt16LE(0, 6);
    endRecord.writeUInt16LE(entries.length, 8);
    endRecord.writeUInt16LE(entries.length, 10);
    endRecord.writeUInt32LE(centralDir.length, 12);
    endRecord.writeUInt32LE(offset, 16);
    endRecord.writeUInt16LE(0, 20);

    return Buffer.concat([...localParts, centralDir, endRecord]);
}

function escapeXml(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Generates a minimal valid single-sheet `.xlsx` workbook buffer (inlineStr cells)
 * with zero external dependencies for `POST /v1/orders/store-promotions/import/` tests.
 */
export function buildSingleSheetXlsxBuffer(rows: string[][]): Buffer {
    const colLetter = (idx: number): string => String.fromCharCode(65 + idx);
    const sheetRowsXml = rows
        .map((row, rIdx) => {
            const cells = row
                .map(
                    (val, cIdx) =>
                        `<c r="${colLetter(cIdx)}${rIdx + 1}" t="inlineStr"><is><t>${escapeXml(val)}</t></is></c>`
                )
                .join('');
            return `<row r="${rIdx + 1}">${cells}</row>`;
        })
        .join('');

    return createZipBuffer([
        {
            name: '[Content_Types].xml',
            content:
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
                '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
                '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
                '<Default Extension="xml" ContentType="application/xml"/>' +
                '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
                '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
                '</Types>',
        },
        {
            name: '_rels/.rels',
            content:
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
                '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
                '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
                '</Relationships>',
        },
        {
            name: 'xl/workbook.xml',
            content:
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
                '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
                '<sheets><sheet name="Promotions" sheetId="1" r:id="rId1"/></sheets>' +
                '</workbook>',
        },
        {
            name: 'xl/_rels/workbook.xml.rels',
            content:
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
                '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
                '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
                '</Relationships>',
        },
        {
            name: 'xl/worksheets/sheet1.xml',
            content:
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
                '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
                `<sheetData>${sheetRowsXml}</sheetData>` +
                '</worksheet>',
        },
    ]);
}
