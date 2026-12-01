import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export interface CompressIosXmlOptions {
    includeHidden?: boolean;
}

export interface CompressIosXmlResult {
    compact: string;
    rawChars: number;
    compactChars: number;
    savedPercent: number;
    nodeCount: number;
}

const NOISE_TYPES = new Set([
    'AppiumAUT',
    'XCUIElementTypeApplication',
    'XCUIElementTypeWindow',
    'XCUIElementTypeOther',
    'XCUIElementTypeScrollView',
    'XCUIElementTypeTable',
    'XCUIElementTypeCollectionView',
    'XCUIElementTypeCell',
    'XCUIElementTypeNavigationBar',
    'XCUIElementTypeTabBar',
]);

const INTERACTIVE_TYPES = new Set([
    'XCUIElementTypeButton',
    'XCUIElementTypeTextField',
    'XCUIElementTypeSecureTextField',
    'XCUIElementTypeSearchField',
    'XCUIElementTypeSwitch',
    'XCUIElementTypeSlider',
    'XCUIElementTypeLink',
    'XCUIElementTypeTab',
    'XCUIElementTypeAlert',
    'XCUIElementTypeSheet',
    'XCUIElementTypeStaticText',
    'XCUIElementTypeImage',
    'XCUIElementTypeCell',
]);

function parseAttrs(attrString: string): Record<string, string> {
    const attrs: Record<string, string> = {};
    const regex = /([a-zA-Z0-9_:-]+)="([^"]*)"/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(attrString)) !== null) {
        attrs[match[1]] = match[2];
    }
    return attrs;
}

function shortenType(tag: string): string {
    return tag.replace(/^XCUIElementType/, '');
}

/**
 * Compresses raw iOS XCUITest XML page source into a compact indented element tree.
 * Strips invisible nodes, geometry (x/y/width/height), and empty wrapper containers,
 * keeping only locator-relevant attributes (`name`, `label`, `value`, `enabled=false`).
 */
export function compressIosXml(xml: string, options: CompressIosXmlOptions = {}): CompressIosXmlResult {
    const includeHidden = Boolean(options.includeHidden);
    const outLines: string[] = [];
    const tagRegex = /<(\/?)([a-zA-Z0-9_:-]+)([^>]*?)(\/?)>/g;

    let depth = 0;
    let hiddenDepth: number | null = null;
    let nodeCount = 0;

    let match: RegExpExecArray | null;
    while ((match = tagRegex.exec(xml)) !== null) {
        const isClosing = match[1] === '/';
        const tag = match[2];
        const attrRaw = match[3] || '';
        const isSelfClosing = match[4] === '/';

        if (isClosing) {
            depth = Math.max(0, depth - 1);
            if (hiddenDepth !== null && depth < hiddenDepth) {
                hiddenDepth = null;
            }
            continue;
        }

        const attrs = parseAttrs(attrRaw);
        const isHidden = attrs.visible === 'false';

        if (!includeHidden && hiddenDepth === null && isHidden) {
            if (!isSelfClosing) {
                hiddenDepth = depth + 1;
                depth += 1;
            }
            continue;
        }

        if (!includeHidden && hiddenDepth !== null) {
            if (!isSelfClosing) depth += 1;
            continue;
        }

        const name = attrs.name?.trim() || '';
        const label = attrs.label?.trim() || '';
        const value = attrs.value?.trim() || '';
        const enabled = attrs.enabled;
        const hasIdentity = Boolean(name || label || value);

        // Emit node if it has locator identity or is an interactive non-wrapper element
        const shouldEmit = hasIdentity || (!NOISE_TYPES.has(tag) && INTERACTIVE_TYPES.has(tag));

        if (shouldEmit) {
            const parts: string[] = [shortenType(tag)];
            if (name) parts.push(`id="${name}"`);
            if (label && label !== name) parts.push(`label="${label}"`);
            if (value && value !== label && value !== name) parts.push(`val="${value}"`);
            if (enabled === 'false') parts.push('disabled');
            if (isHidden) parts.push('hidden');

            const indent = '  '.repeat(Math.min(depth, 10));
            outLines.push(`${indent}${parts.join(' ')}`);
            nodeCount += 1;
        }

        if (!isSelfClosing) {
            depth += 1;
        }
    }

    const compact = outLines.join('\n') + (outLines.length > 0 ? '\n' : '');
    const rawChars = xml.length;
    const compactChars = compact.length;
    const savedPercent = rawChars > 0 ? Math.max(0, Math.round(((rawChars - compactChars) / rawChars) * 100)) : 0;

    return { compact, rawChars, compactChars, savedPercent, nodeCount };
}

// CLI mode: `tsx scripts/compress-ios-xml.ts <path-to-dump.xml> [--include-hidden]`
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
    const fileArg = process.argv[2];
    const includeHidden = process.argv.includes('--include-hidden');

    if (!fileArg) {
        console.error('Usage: tsx scripts/compress-ios-xml.ts <dump.xml> [--include-hidden]');
        process.exit(1);
    }

    const inputPath = path.isAbsolute(fileArg) ? fileArg : path.resolve(process.cwd(), fileArg);
    if (!fs.existsSync(inputPath)) {
        console.error(`File not found: ${inputPath}`);
        process.exit(1);
    }

    const xml = fs.readFileSync(inputPath, 'utf8');
    const result = compressIosXml(xml, { includeHidden });
    const outPath = inputPath.replace(/\.xml$/i, '.compact.txt');
    fs.writeFileSync(outPath, result.compact, 'utf8');

    console.log(
        `Compressed ${path.basename(inputPath)} -> ${path.basename(outPath)} (${result.nodeCount} nodes, ${result.rawChars} -> ${result.compactChars} chars, -${result.savedPercent}%)`
    );
}
