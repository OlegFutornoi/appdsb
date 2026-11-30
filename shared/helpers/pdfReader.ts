import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface ParsedPdfContent {
    pageCount: number;
    text: string;
    pages: string[];
}

/**
 * Extracts text per page from a PDF buffer using Python `pypdf`.
 */
export function extractPdfText(pdfBuffer: Buffer): ParsedPdfContent {
    if (pdfBuffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
        throw new Error('Buffer does not start with valid %PDF- header.');
    }

    const tmpPath = path.join(os.tmpdir(), `appds-pdf-${process.pid}-${crypto.randomUUID()}.pdf`);
    fs.writeFileSync(tmpPath, pdfBuffer, { mode: 0o600 });
    try {
        const pyScript = [
            'import json, sys',
            'from pypdf import PdfReader',
            'reader = PdfReader(sys.argv[1])',
            'pages = [(p.extract_text() or "") for p in reader.pages]',
            'print(json.dumps({"pageCount": len(pages), "pages": pages, "text": "\\n".join(pages)}, ensure_ascii=False))',
        ].join('\n');

        const stdout = execFileSync('python3', ['-c', pyScript, tmpPath], {
            encoding: 'utf8',
            maxBuffer: 10 * 1024 * 1024,
            timeout: 15_000,
        });
        return JSON.parse(stdout) as ParsedPdfContent;
    } finally {
        if (fs.existsSync(tmpPath)) {
            fs.unlinkSync(tmpPath);
        }
    }
}

/**
 * Formats a numeric string/number into Ukrainian PDF currency representation (`34 602,27` or `34602,27`).
 * Returns a digit-bounded, whitespace-tolerant regex matching `pypdf` extracted text (which may insert extra spaces).
 */
export function formatUahRegex(value: string | number): RegExp {
    const num = Number(value);
    if (!Number.isFinite(num)) {
        throw new Error(`Invalid numeric value for UAH formatting: ${String(value)}`);
    }
    const fixed = num.toFixed(2);
    const [intPart, decPart] = fixed.split('.');
    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '\\s*');
    return new RegExp(`(?<!\\d)${grouped}[,.]${decPart}(?!\\d)`);
}
