#!/usr/bin/env tsx
/**
 * APPDS Behavioral Mutation / Fault-Seeding Gate (`npm run test:mutation`).
 *
 * Inspired by Meta ACH & Enterprise AIxQE fault-seeding gates:
 * dynamically loads Zod contract schemas and injects adversarial mutant payloads
 * (empty object `{}`, `null`, primitive mismatch, type-poisoned fields, invalid arrays)
 * to prove schemas actively kill broken payloads rather than silently passing.
 *
 * Purely in-memory: never mutates source files on disk.
 *
 * Usage:
 *   npx tsx scripts/mutation-check.ts [--changed|--all-schemas|<file...>] [--json]
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

interface ZodLikeSchema {
    safeParse: (input: unknown) => { success: boolean };
    def?: {
        type?: string;
        shape?: Record<string, unknown>;
        innerType?: ZodLikeSchema;
        in?: ZodLikeSchema;
    };
    _def?: {
        type?: string;
        typeName?: string;
        shape?: Record<string, unknown> | (() => Record<string, unknown>);
    };
}

interface MutantCase {
    name: string;
    payload: unknown;
}

interface SurvivingMutant {
    file: string;
    schemaName: string;
    schemaType: string;
    mutant: string;
    reason: string;
}

const repoRoot = process.cwd();
const argv = process.argv.slice(2);

let mode: 'changed' | 'all' | 'explicit' = 'all';
let outputJson = false;
const explicitFiles: string[] = [];

for (const arg of argv) {
    if (arg === '--changed') {
        mode = 'changed';
    } else if (arg === '--all-schemas') {
        mode = 'all';
    } else if (arg === '--json') {
        outputJson = true;
    } else if (arg === '--help' || arg === '-h') {
        console.log('Usage: npx tsx scripts/mutation-check.ts [--changed|--all-schemas|<schema.ts...>] [--json]');
        process.exit(0);
    } else if (!arg.startsWith('-')) {
        mode = 'explicit';
        explicitFiles.push(path.resolve(repoRoot, arg));
    } else {
        console.error(`[mutation-check] Unknown argument "${arg}".`);
        process.exit(1);
    }
}

function isZodSchema(val: unknown): val is ZodLikeSchema {
    return typeof val === 'object' && val !== null && typeof (val as ZodLikeSchema).safeParse === 'function';
}

function getSchemaType(schema: ZodLikeSchema): string {
    return schema.def?.type || schema._def?.type || schema._def?.typeName || 'unknown';
}

function getObjectShapeKeys(schema: ZodLikeSchema): string[] {
    const rawShape = schema.def?.shape ?? schema._def?.shape;
    if (!rawShape) return [];
    const resolved = typeof rawShape === 'function' ? rawShape() : rawShape;
    return resolved && typeof resolved === 'object' ? Object.keys(resolved) : [];
}

function walkSchemas(dir: string, out: string[] = []): string[] {
    if (!fs.existsSync(dir)) return out;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            walkSchemas(full, out);
        } else if (full.includes(`${path.sep}schemas${path.sep}`) && entry.name.endsWith('.ts')) {
            out.push(full);
        }
    }
    return out;
}

function collectChangedSchemaFiles(): string[] {
    const status = execFileSync('git', ['status', '--porcelain=v1', '-uall'], {
        cwd: repoRoot,
        encoding: 'utf8',
    }).trimEnd();
    const out: string[] = [];
    for (const line of status.split(/\r?\n/).filter(Boolean)) {
        const code = line.slice(0, 2);
        if (code.includes('D')) continue;
        let rel = line.slice(3).trim();
        if (rel.includes(' -> ')) rel = rel.split(' -> ')[1].trim();
        if (rel.startsWith('"') && rel.endsWith('"')) rel = rel.slice(1, -1);
        if (rel.startsWith('shared/api/') && rel.includes('/schemas/') && rel.endsWith('.ts')) {
            const full = path.resolve(repoRoot, rel);
            if (fs.existsSync(full)) out.push(full);
        }
    }
    return [...new Set(out)].sort();
}

function buildMutantsForSchema(schema: ZodLikeSchema, schemaType: string): MutantCase[] {
    const sentinelSymbolObj = { __appds_mutant_poison__: Number.NaN, __nested__: ['__POISON__'] };
    const baseMutants: MutantCase[] = [
        { name: 'UNDEFINED_PAYLOAD', payload: undefined },
        { name: 'POISONED_SENTINEL_OBJECT', payload: sentinelSymbolObj },
    ];

    if (schemaType === 'object') {
        const keys = getObjectShapeKeys(schema);
        const poisonedFields: Record<string, unknown> = {};
        for (const k of keys) {
            poisonedFields[k] = { __poison_type__: Number.NaN };
        }
        return [
            ...baseMutants,
            { name: 'EMPTY_OBJECT', payload: {} },
            { name: 'NULL_PAYLOAD', payload: null },
            { name: 'PRIMITIVE_STRING', payload: '__MUTANT_STRING__' },
            { name: 'PRIMITIVE_NUMBER', payload: -999999 },
            { name: 'ARRAY_INSTEAD_OF_OBJECT', payload: [1, 2, 3] },
            ...(keys.length > 0 ? [{ name: 'ALL_FIELDS_TYPE_POISONED', payload: poisonedFields }] : []),
        ];
    }

    if (schemaType === 'array') {
        return [
            ...baseMutants,
            { name: 'NULL_PAYLOAD', payload: null },
            { name: 'OBJECT_INSTEAD_OF_ARRAY', payload: {} },
            { name: 'POISONED_ARRAY_ELEMENT', payload: [sentinelSymbolObj] },
        ];
    }

    if (schemaType === 'string' || schemaType === 'number' || schemaType === 'boolean' || schemaType === 'enum') {
        return [
            ...baseMutants,
            { name: 'NULL_PAYLOAD', payload: null },
            { name: 'EMPTY_OBJECT', payload: {} },
            { name: 'ARRAY_PAYLOAD', payload: [sentinelSymbolObj] },
        ];
    }

    // Union / pipe / optional / nullable / custom: at minimum must reject sentinel garbage object
    return [
        { name: 'POISONED_SENTINEL_OBJECT', payload: sentinelSymbolObj },
        { name: 'ARRAY_OF_POISON', payload: [sentinelSymbolObj] },
    ];
}

async function run(): Promise<void> {
    const targetFiles =
        mode === 'explicit'
            ? explicitFiles
            : mode === 'changed'
              ? collectChangedSchemaFiles()
              : walkSchemas(path.join(repoRoot, 'shared/api')).sort();

    let schemasTested = 0;
    let totalMutants = 0;
    let killedMutants = 0;
    const survivors: SurvivingMutant[] = [];

    for (const filePath of targetFiles) {
        const rel = path.relative(repoRoot, filePath).split(path.sep).join('/');
        const mod = (await import(pathToFileURL(filePath).href)) as Record<string, unknown>;

        for (const [exportName, exportVal] of Object.entries(mod)) {
            if (!isZodSchema(exportVal)) continue;
            const schemaType = getSchemaType(exportVal);
            schemasTested += 1;

            // Block z.any() / z.unknown() exported as contract schemas
            if (schemaType === 'any' || schemaType === 'unknown') {
                totalMutants += 1;
                survivors.push({
                    file: rel,
                    schemaName: exportName,
                    schemaType,
                    mutant: 'UNCONSTRAINED_SCHEMA',
                    reason: `Exported schema uses unconstrained type "${schemaType}".`,
                });
                continue;
            }

            const mutants = buildMutantsForSchema(exportVal, schemaType);
            for (const m of mutants) {
                totalMutants += 1;
                const parsed = exportVal.safeParse(m.payload);
                if (!parsed.success) {
                    killedMutants += 1;
                } else {
                    survivors.push({
                        file: rel,
                        schemaName: exportName,
                        schemaType,
                        mutant: m.name,
                        reason: `Schema "${exportName}" (${schemaType}) ACCEPTED mutant payload ${m.name}.`,
                    });
                }
            }
        }
    }

    const killRatePct = totalMutants > 0 ? Number(((killedMutants / totalMutants) * 100).toFixed(1)) : 100;
    const result = {
        mode,
        filesScanned: targetFiles.length,
        schemasTested,
        totalMutants,
        killedMutants,
        survivingMutantsCount: survivors.length,
        killRatePct,
        status: survivors.length === 0 ? 'PASS' : 'FAIL',
        survivors,
    };

    if (outputJson) {
        console.log(JSON.stringify(result, null, 2));
    } else {
        console.log('\nAPPDS Schema Mutation / Fault-Seeding Gate');
        console.log(
            `Mode: ${mode} | Files: ${targetFiles.length} | Schemas: ${schemasTested} | Mutants Killed: ${killedMutants}/${totalMutants} (${killRatePct}%)`
        );
        console.log('─'.repeat(64));
        if (survivors.length > 0) {
            for (const s of survivors) {
                console.error(`  ✖ [${s.mutant}] ${s.file} :: ${s.schemaName} — ${s.reason}`);
            }
            console.log('\nRESULT: FAIL (surviving mutants detected)');
        } else {
            console.log('RESULT: PASS (100% mutants killed)');
        }
    }

    process.exit(survivors.length === 0 ? 0 : 1);
}

run().catch((err) => {
    console.error(`[mutation-check] Fatal error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
});
