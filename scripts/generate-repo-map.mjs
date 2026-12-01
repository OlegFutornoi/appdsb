#!/usr/bin/env node
/**
 * APPDS AST Repo Map Generator (`npm run repo:map`).
 *
 * Uses the TypeScript Compiler API to generate a compact symbol index (`docs/repo-map.md`)
 * of exported classes, methods, functions, and interfaces across `shared/`, `screens/`, and `pages/`.
 * Agents read 1 compact file instead of opening 15+ source files when locating existing APIs/helpers.
 *
 * Usage:
 *   node scripts/generate-repo-map.mjs [--check] [--stdout]
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const checkOnly = process.argv.includes('--check');
const toStdout = process.argv.includes('--stdout');

const SCAN_SECTIONS = [
    { title: 'Shared API Clients', dir: 'shared/api' },
    { title: 'Shared Helpers & Web', dir: 'shared/helpers' },
    { title: 'Shared Web Sessions', dir: 'shared/web' },
    { title: 'DS iOS Screens', dir: 'tests/mobile/ds/screens' },
    { title: 'DSB iOS Screens', dir: 'tests/mobile/dsb/screens' },
    { title: 'DS CRM Web Pages', dir: 'tests/web/ds/crm/pages' },
    { title: 'DS HR Web Pages', dir: 'tests/web/ds/hr/pages' },
    { title: 'DSB CRM Web Pages', dir: 'tests/web/dsb/crm/pages' },
    { title: 'DSB HR Web Pages', dir: 'tests/web/dsb/hr/pages' },
];

function walkTsFiles(dirPath, out = []) {
    if (!fs.existsSync(dirPath)) return out;
    const entries = fs.readdirSync(dirPath, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
        const full = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
            walkTsFiles(full, out);
        } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
            out.push(full);
        }
    }
    return out;
}

function hasExportModifier(node) {
    const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
    return Boolean(mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
}

function isPrivateOrProtected(node) {
    const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
    return Boolean(
        mods?.some((m) => m.kind === ts.SyntaxKind.PrivateKeyword || m.kind === ts.SyntaxKind.ProtectedKeyword)
    );
}

function formatParams(params, sf) {
    return params
        .map((p) => {
            const name = p.name.getText(sf);
            const opt = p.questionToken ? '?' : '';
            return `${name}${opt}`;
        })
        .join(', ');
}

function extractSymbols(filePath) {
    const raw = fs.readFileSync(filePath, 'utf8');
    const sf = ts.createSourceFile(filePath, raw, ts.ScriptTarget.Latest, true);
    const symbols = [];

    for (const stmt of sf.statements) {
        if (!hasExportModifier(stmt)) continue;

        if (ts.isClassDeclaration(stmt) && stmt.name) {
            const methods = [];
            for (const member of stmt.members) {
                if (isPrivateOrProtected(member)) continue;
                if (ts.isMethodDeclaration(member) && member.name) {
                    const mName = member.name.getText(sf);
                    if (mName.startsWith('_')) continue;
                    methods.push(`${mName}(${formatParams(member.parameters, sf)})`);
                } else if (ts.isGetAccessorDeclaration(member) && member.name) {
                    methods.push(`get ${member.name.getText(sf)}`);
                }
            }
            const suffix = methods.length > 0 ? `: ${methods.join(', ')}` : '';
            symbols.push(`class \`${stmt.name.text}\`${suffix}`);
        } else if (ts.isFunctionDeclaration(stmt) && stmt.name) {
            symbols.push(`fn \`${stmt.name.text}(${formatParams(stmt.parameters, sf)})\``);
        } else if (ts.isVariableStatement(stmt)) {
            for (const decl of stmt.declarationList.declarations) {
                if (ts.isIdentifier(decl.name)) {
                    symbols.push(`const \`${decl.name.text}\``);
                }
            }
        } else if (ts.isInterfaceDeclaration(stmt) || ts.isTypeAliasDeclaration(stmt)) {
            symbols.push(`type \`${stmt.name.text}\``);
        }
    }

    return symbols;
}

function generateMarkdown() {
    const lines = [
        '# APPDS Repo Map (Auto-Generated)',
        '',
        '> Compact AST symbol index for token-efficient navigation. Regenerate via `npm run repo:map`.',
        '',
    ];

    let totalFiles = 0;

    for (const section of SCAN_SECTIONS) {
        const absDir = path.join(root, section.dir);
        const files = walkTsFiles(absDir);
        if (files.length === 0) continue;

        lines.push(`## ${section.title} (\`${section.dir}/\`)`, '');
        for (const f of files) {
            const rel = path.relative(root, f).replace(/\\/g, '/');
            const symbols = extractSymbols(f);
            if (symbols.length === 0) continue;
            totalFiles += 1;
            lines.push(`- **\`${rel}\`** — ${symbols.join(' | ')}`);
        }
        lines.push('');
    }

    lines.push('---', '', `_Indexed ${totalFiles} files._`, '');
    return lines.join('\n');
}

const output = generateMarkdown();
const outPath = path.join(root, 'docs/repo-map.md');

if (toStdout) {
    process.stdout.write(output);
    process.exit(0);
}

if (checkOnly) {
    if (!fs.existsSync(outPath) || fs.readFileSync(outPath, 'utf8') !== output) {
        console.error('FAIL: docs/repo-map.md is out of date. Run `npm run repo:map` to update it.');
        process.exit(1);
    }
    console.log('OK: docs/repo-map.md is up to date.');
    process.exit(0);
}

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, output, 'utf8');
console.log(`Generated ${path.relative(root, outPath)} (${output.split('\n').length} lines).`);
