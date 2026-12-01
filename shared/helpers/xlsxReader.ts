import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface XlsxCell {
    ref: string;
    col: string;
    value: string;
    cellType: string;
    isText: boolean;
    numFmt: string;
}

export interface XlsxRow {
    rowNumber: number;
    cells: XlsxCell[];
}

export interface ParsedXlsxWorkbook {
    sheetNames: string[];
    activeSheetName: string;
    rows: XlsxRow[];
}

/**
 * Parses an XLSX buffer using Python stdlib (`zipfile` + `xml.etree.ElementTree`, zero external deps).
 * Extracts sheet names, cell values, OOXML cell types (`s`, `inlineStr`, `str`, `n`),
 * and resolved Excel number formats (`xl/styles.xml` -> `numFmt`, e.g. `0.00%`).
 */
export function parseXlsxBuffer(xlsxBuffer: Buffer): ParsedXlsxWorkbook {
    if (xlsxBuffer.length < 4 || xlsxBuffer.subarray(0, 2).toString('ascii') !== 'PK') {
        throw new Error('Buffer does not start with valid ZIP/XLSX magic header (PK).');
    }

    const tmpPath = path.join(os.tmpdir(), `appds-xlsx-${process.pid}-${crypto.randomUUID()}.xlsx`);
    fs.writeFileSync(tmpPath, xlsxBuffer, { mode: 0o600 });
    try {
        const pyScript = [
            'import json, re, sys, zipfile',
            'import xml.etree.ElementTree as ET',
            'NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}',
            'BUILTIN_FMTS = {0: "General", 1: "0", 2: "0.00", 9: "0%", 10: "0.00%", 49: "@"}',
            'with zipfile.ZipFile(sys.argv[1], "r") as zf:',
            '    wb_root = ET.fromstring(zf.read("xl/workbook.xml"))',
            '    sheet_names = [s.attrib.get("name", "") for s in wb_root.findall(".//m:sheets/m:sheet", NS)]',
            '    shared = []',
            '    if "xl/sharedStrings.xml" in zf.namelist():',
            '        ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))',
            '        for si in ss_root.findall("m:si", NS):',
            '            shared.append("".join(t.text or "" for t in si.findall(".//m:t", NS)))',
            '    custom_fmts = dict(BUILTIN_FMTS)',
            '    xf_fmts = []',
            '    if "xl/styles.xml" in zf.namelist():',
            '        st_root = ET.fromstring(zf.read("xl/styles.xml"))',
            '        for nf in st_root.findall(".//m:numFmts/m:numFmt", NS):',
            '            nf_id = int(nf.attrib.get("numFmtId", "-1"))',
            '            custom_fmts[nf_id] = nf.attrib.get("formatCode", "")',
            '        for xf in st_root.findall(".//m:cellXfs/m:xf", NS):',
            '            nf_id = int(xf.attrib.get("numFmtId", "0"))',
            '            xf_fmts.append(custom_fmts.get(nf_id, str(nf_id)))',
            '    sheet_files = sorted(n for n in zf.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml"))',
            '    if not sheet_files:',
            '        raise RuntimeError("No worksheet XML found in XLSX archive")',
            '    ws_root = ET.fromstring(zf.read(sheet_files[0]))',
            '    rows = []',
            '    for r in ws_root.findall(".//m:sheetData/m:row", NS):',
            '        row_num = int(r.attrib.get("r", "0"))',
            '        cells = []',
            '        for c in r.findall("m:c", NS):',
            '            ref = c.attrib.get("r", "")',
            '            col = re.sub(r"[0-9]+", "", ref)',
            '            ctype = c.attrib.get("t", "n")',
            '            style_idx = int(c.attrib.get("s", "-1"))',
            '            num_fmt = xf_fmts[style_idx] if 0 <= style_idx < len(xf_fmts) else "General"',
            '            val = ""',
            '            if ctype == "s":',
            '                v = c.find("m:v", NS)',
            '                idx = int(v.text) if (v is not None and v.text) else -1',
            '                val = shared[idx] if 0 <= idx < len(shared) else ""',
            '            elif ctype == "inlineStr":',
            '                val = "".join(t.text or "" for t in c.findall(".//m:t", NS))',
            '            else:',
            '                v = c.find("m:v", NS)',
            '                val = (v.text or "") if v is not None else ""',
            '            is_text = ctype in ("s", "inlineStr", "str")',
            '            cells.append({"ref": ref, "col": col, "value": val, "cellType": ctype, "isText": is_text, "numFmt": num_fmt})',
            '        rows.append({"rowNumber": row_num, "cells": cells})',
            '    print(json.dumps({"sheetNames": sheet_names, "activeSheetName": sheet_names[0] if sheet_names else "", "rows": rows}, ensure_ascii=False))',
        ].join('\n');

        const stdout = execFileSync('python3', ['-c', pyScript, tmpPath], {
            encoding: 'utf8',
            maxBuffer: 20 * 1024 * 1024,
            timeout: 15_000,
        });
        return JSON.parse(stdout) as ParsedXlsxWorkbook;
    } finally {
        if (fs.existsSync(tmpPath)) {
            fs.unlinkSync(tmpPath);
        }
    }
}

export function getRowValues(workbook: ParsedXlsxWorkbook, rowNumber: number): string[] {
    const row = workbook.rows.find((r) => r.rowNumber === rowNumber);
    return row ? row.cells.map((c) => c.value) : [];
}

export function getCellByCol(row: XlsxRow, colLetter: string): XlsxCell | undefined {
    return row.cells.find((c) => c.col === colLetter);
}

export function extractFilenameFromDisposition(contentDisposition: string): string {
    const match = contentDisposition.match(/filename="?([^";]+)"?/i);
    return match ? match[1].trim() : '';
}
