import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/**
 * APPDS Zero-Trust AST Test Auditor (`npm run audit:tests`).
 *
 * Mechanically enforces anti-cheat rules from `.agents/rules/coding-guardrails.md`
 * using the TypeScript Compiler API so agents cannot silently weaken assertions,
 * write all-optional Zod schemas, leak raw fetch() without timeouts, or add UI->API fallbacks.
 *
 * Optional CLI: `node scripts/audit-tests.mjs [targetDirOrFile...] | --changed | --staged`.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const LEGACY_AMBIGUOUS_STATUS_ALLOWLIST = new Set([
    'tests/api/ds/contractors/contractor-registration.negative.api.spec.ts',
    'tests/api/ds/crm-logic-v22/crm-logic-v22.negative.api.spec.ts',
    'tests/api/ds/order-clone/order-clone.negative.api.spec.ts',
    'tests/api/ds/order-deeplink/order-deeplink.negative.api.spec.ts',
    'tests/api/ds/order-shift-calendar/order-shift-calendar.negative.api.spec.ts',
    'tests/api/ds/security/registration-security.negative.api.spec.ts',
    'tests/api/ds/shift-lifecycle/apply-concurrency.negative.api.spec.ts',
    'tests/api/ds/shift-lifecycle/assignment.negative.api.spec.ts',
    'tests/api/ds/shift-lifecycle/confirmation-security.negative.api.spec.ts',
    'tests/api/ds/shift-lifecycle/moderation.negative.api.spec.ts',
    'tests/api/ds/shift-lifecycle/shift-lifecycle.negative.api.spec.ts',
    'tests/api/ds/shift-lifecycle/shift-transit.negative.api.spec.ts',
    'tests/api/ds/shift-queue/shift-queue.negative.api.spec.ts',
    'tests/api/dsb/billing/billing.negative.api.spec.ts',
    'tests/api/dsb/crm-invites/crm-invites.negative.api.spec.ts',
]);

const DEFAULT_SCAN_ROOTS = ['tests', 'shared', 'config', 'scripts'];
const SPEC_CONTENT_BASELINE = 'config/spec-content-baseline.json';
const SPEC_CONTENT_RULE = 'SPEC_TESTS_ONLY';
const SUITE_CALL = /^(?:test\.)?describe(?:\.(?:only|skip|fixme|serial|parallel)(?:\.(?:only|skip))?)?$/;
const TEST_CALL =
    /^(?:(?:it|test|specify)\.(?:only|skip|fixme|fail|todo|slow|setTimeout|use|beforeEach|afterEach|beforeAll|afterAll|describe\.configure)|it|test|specify|before|after|beforeEach|afterEach|this\.timeout)$/;
const specPrinter = ts.createPrinter({ removeComments: true, newLine: ts.NewLineKind.LineFeed });
const WDA_METHODS = new Set([
    'getPageSource',
    'takeScreenshot',
    'isDisplayed',
    'isExisting',
    'getLocation',
    'getSize',
    'getAttribute',
    'click',
    'waitForDisplayed',
]);

function walkTsFiles(targetPath, out = []) {
    if (!fs.existsSync(targetPath)) return out;
    const stat = fs.statSync(targetPath);
    if (stat.isFile()) {
        if (targetPath.endsWith('.ts') || targetPath.endsWith('.mjs')) {
            out.push(targetPath);
        }
        return out;
    }
    for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) continue;
        walkTsFiles(path.join(targetPath, entry.name), out);
    }
    return out;
}

function getLine(sf, node) {
    return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

function hasRefineAncestor(node) {
    let cur = node.parent;
    while (cur) {
        if (ts.isPropertyAccessExpression(cur) && (cur.name.text === 'refine' || cur.name.text === 'superRefine')) {
            return true;
        }
        if (ts.isVariableDeclaration(cur) || ts.isStatement(cur)) break;
        cur = cur.parent;
    }
    return false;
}

function containsCallTo(node, predicate) {
    let found = false;
    const visit = (n) => {
        if (found) return;
        if (ts.isCallExpression(n) && predicate(n)) {
            found = true;
            return;
        }
        ts.forEachChild(n, visit);
    };
    visit(node);
    return found;
}

function auditSpecContent(sf, legacyFingerprints, report, onRemaining) {
    const remaining = [...legacyFingerprints];
    const reject = (node, message) => {
        const fingerprint = createHash('sha256')
            .update(specPrinter.printNode(ts.EmitHint.Unspecified, node, sf))
            .digest('hex')
            .slice(0, 24);
        const index = remaining.indexOf(fingerprint);
        if (index >= 0) {
            remaining.splice(index, 1);
            return;
        }
        report(SPEC_CONTENT_RULE, node, message);
    };

    const isSupportDeclaration = (node) =>
        ts.isFunctionDeclaration(node) ||
        ts.isClassDeclaration(node) ||
        ts.isInterfaceDeclaration(node) ||
        ts.isTypeAliasDeclaration(node) ||
        ts.isEnumDeclaration(node) ||
        ts.isModuleDeclaration(node);

    const isFunctionValue = (initializer) => {
        if (!initializer) return false;
        const value = ts.skipOuterExpressions(initializer);
        return ts.isArrowFunction(value) || ts.isFunctionExpression(value) || ts.isClassExpression(value);
    };

    const inspectTestBody = (node) => {
        if (isSupportDeclaration(node) || (ts.isVariableDeclaration(node) && isFunctionValue(node.initializer))) {
            reject(node, 'Move the local helper, type, or class to a support module and import it.');
            return;
        }
        ts.forEachChild(node, inspectTestBody);
    };

    const inspectSuite = (statements) => {
        for (const statement of statements) {
            if (ts.isImportDeclaration(statement) || ts.isEmptyStatement(statement)) continue;
            if (
                ts.isVariableStatement(statement) &&
                !statement.modifiers?.length &&
                statement.declarationList.flags & ts.NodeFlags.Let &&
                statement.declarationList.declarations.every((declaration) => !declaration.initializer)
            ) {
                // Hooks can assign state shared with tests in the same suite.
                continue;
            }
            if (
                ts.isForOfStatement(statement) &&
                ts.isBlock(statement.statement) &&
                ts.isIdentifier(statement.expression)
            ) {
                inspectSuite(statement.statement.statements);
                continue;
            }
            if (ts.isExpressionStatement(statement) && ts.isCallExpression(statement.expression)) {
                const call = statement.expression;
                const name = call.expression.getText(sf).replace(/\s+/g, '');
                const callback = call.arguments.at(-1);
                if (
                    SUITE_CALL.test(name) &&
                    callback &&
                    (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback))
                ) {
                    if (ts.isBlock(callback.body)) {
                        inspectSuite(callback.body.statements);
                    } else {
                        reject(callback.body, 'Use a suite block containing test registrations or hooks.');
                    }
                    continue;
                }
                if (TEST_CALL.test(name)) {
                    inspectTestBody(call);
                    continue;
                }
            }
            reject(
                statement,
                'Keep suite-level code to test registration, hooks, runner configuration, and uninitialized hook state. Move support code to an imported module.'
            );
        }
    };

    inspectSuite(sf.statements);
    onRemaining?.(remaining);
}

function checkFrozenSpecBaseline(headBaseline, stagedBaseline, violations) {
    for (const [rel, stagedFps] of Object.entries(stagedBaseline)) {
        const headFps = headBaseline[rel] ?? [];
        const available = [...headFps];
        let addedCount = 0;
        for (const fp of stagedFps) {
            const idx = available.indexOf(fp);
            if (idx >= 0) {
                available.splice(idx, 1);
            } else {
                addedCount++;
            }
        }
        if (addedCount > 0) {
            violations.push({
                rule: 'SPEC_BASELINE_FROZEN',
                file: SPEC_CONTENT_BASELINE,
                line: 1,
                message: `Refusing ${addedCount} new grandfathered entry/entries for "${rel}". Extract support code to support/ instead of growing the baseline.`,
            });
        }
    }
}

function auditFile(filePath, sourceText, violations, specContentBaseline, remainingByFile) {
    const rel = path.relative(root, filePath).split(path.sep).join('/');
    const sf = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true);

    const isSpec = rel.endsWith('.spec.ts');
    const isSchema = rel.startsWith('shared/api/') && rel.includes('/schemas/') && rel.endsWith('.ts');
    const isMobileScreenOrE2e =
        (rel.startsWith('tests/mobile/') && rel.includes('/screens/')) || rel.startsWith('tests/e2e/');
    const isWdaScope = rel.startsWith('tests/mobile/') || rel === 'scripts/dump-screen.ts';
    const isHttpClient = rel === 'shared/api/httpClient.ts';

    const report = (rule, node, message) => {
        violations.push({
            rule,
            file: rel,
            line: node ? getLine(sf, node) : 1,
            message,
        });
    };

    if (isSpec) {
        auditSpecContent(sf, specContentBaseline[rel] ?? [], report, (remaining) => {
            if (remainingByFile) remainingByFile.set(rel, remaining);
        });
    }

    // AP-22: scaffold stubs must never survive into committed tests (they are intentionally RED placeholders).
    if (rel.startsWith('tests/') && /SCAFFOLD_TODO/.test(sourceText)) {
        const idx = sourceText.indexOf('SCAFFOLD_TODO');
        violations.push({
            rule: 'NO_SCAFFOLD_TODO',
            file: rel,
            line: sf.getLineAndCharacterOfPosition(idx).line + 1,
            message: 'Scaffold placeholder `SCAFFOLD_TODO` left in test code. Replace it with real assertions.',
        });
    }

    // Rule 1: @prod_safe must never coexist with fuzzing/SQLi/XSS probes (checked per describe block + whole file)
    const fuzzTokens = [
        'SECURITY_FUZZ_PAYLOADS',
        'DEEPLINK_PATH_BVA_CASES',
        "' OR '1'='1",
        "' OR 1=1",
        '<script>',
        'UNION SELECT',
        'DROP TABLE',
        '..%2F',
    ];
    if (isSpec && /@prod_safe(?![a-zA-Z0-9_])/.test(sourceText)) {
        const hasMutatingBlock = /@mutating(?![a-zA-Z0-9_])/.test(sourceText);
        if (!hasMutatingBlock && fuzzTokens.some((tok) => sourceText.includes(tok))) {
            report(
                'NO_PROD_SAFE_FUZZ',
                null,
                'Spec tagged @prod_safe contains SQLi/XSS/traversal/fuzz payloads (must be @mutating).'
            );
        }
        // AP-013: @prod_safe specs must never perform HTTP state mutations (POST/PUT/PATCH/DELETE).
        if (!hasMutatingBlock) {
            const mutationCallRegex =
                /\.(post|put|patch|delete|postRaw|putRaw|patchRaw|deleteRaw)\s*\(|method\s*:\s*['"](POST|PUT|PATCH|DELETE)['"]/i;
            const match = mutationCallRegex.exec(sourceText);
            if (match) {
                const lineNum = sf.getLineAndCharacterOfPosition(match.index).line + 1;
                violations.push({
                    rule: 'NO_PROD_SAFE_MUTATION',
                    file: rel,
                    line: lineNum,
                    message: `Spec tagged @prod_safe performs HTTP mutation (${match[0].trim()}). Tag as @mutating or use read-only requests.`,
                });
            }
        }
    }

    const visit = (node) => {
        if (
            rel.startsWith('tests/mobile/') &&
            rel.includes('/screens/') &&
            ts.isBinaryExpression(node) &&
            node.operatorToken.kind === ts.SyntaxKind.BarBarToken &&
            containsCallTo(
                node.left,
                ({ expression }) => ts.isPropertyAccessExpression(expression) && expression.name.text === 'includes'
            ) &&
            containsCallTo(
                node.right,
                ({ expression }) =>
                    ts.isPropertyAccessExpression(expression) &&
                    expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
                    expression.name.text === 'isDisplayed'
            )
        ) {
            const method = ts.findAncestor(node, ts.isMethodDeclaration);
            if (method && ts.isIdentifier(method.name) && method.name.text.startsWith('assert')) {
                report(
                    'NO_UNSCOPED_TEXT_FALLBACK',
                    node,
                    'Assert the text on the identified element or one of its descendants. A screen-wide visibility fallback can accept a sibling element (AP-023).'
                );
            }
        }
        if (
            (isSpec || rel.startsWith('shared/helpers/')) &&
            ts.isVariableDeclaration(node) &&
            /^\w*(night|daytime)\w*shiftids$/i.test(node.name.getText(sf)) &&
            node.initializer &&
            /\.filter\s*\([^\n]*\.is_night\b/.test(node.initializer.getText(sf))
        ) {
            report(
                'NO_RESPONSE_DERIVED_NIGHT_SHIFT_ORACLE',
                node,
                'Resolve expected shift IDs from seeded schedules before asserting the returned is_night flag.'
            );
        }
        if (
            isSpec &&
            ts.isCallExpression(node) &&
            /^(test|it)(\.(only|skip|fixme))?$/.test(node.expression.getText(sf)) &&
            node.arguments.some((argument) => ts.isArrowFunction(argument) || ts.isFunctionExpression(argument))
        ) {
            let ancestor = node.parent;
            while (ancestor) {
                if (
                    ts.isCallExpression(ancestor) &&
                    /^(test|it)(\.(only|skip|fixme))?$/.test(ancestor.expression.getText(sf))
                ) {
                    report(
                        'NO_NESTED_TEST_DECLARATION',
                        node,
                        'Declare tests at suite scope, never inside another test callback.'
                    );
                    break;
                }
                ancestor = ancestor.parent;
            }
        }
        // AP-016: a missing test store must never select a real company by position.
        if (
            ts.isBinaryExpression(node) &&
            [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(node.operatorToken.kind) &&
            node.left.getText(sf).includes('DSB_AQTEST_COMPANY_ID') &&
            /\[\s*0\s*\]|\.at\(0\)/.test(node.right.getText(sf))
        ) {
            report('NO_IMPLICIT_AQTEST_TARGET', node, 'Require an explicit test store before writes.');
        }

        // AP-017: raw HTTP clients return normally for failed DELETE requests.
        if (isSpec && ts.isExpressionStatement(node) && ts.isAwaitExpression(node.expression)) {
            const call = node.expression.expression;
            if (ts.isCallExpression(call)) {
                const method = call.expression;
                const rawDelete = ts.isPropertyAccessExpression(method) && /^delete.*Raw$/.test(method.name.text);
                const fetchDelete =
                    method.getText(sf) === 'fetch' &&
                    call.arguments[1] &&
                    ts.isObjectLiteralExpression(call.arguments[1]) &&
                    call.arguments[1].properties.some(
                        (prop) =>
                            ts.isPropertyAssignment(prop) &&
                            prop.name.getText(sf) === 'method' &&
                            ts.isStringLiteral(prop.initializer) &&
                            prop.initializer.text.toUpperCase() === 'DELETE'
                    );
                if (rawDelete || fetchDelete)
                    report(
                        'NO_DISCARDED_DELETE_RESPONSE',
                        node,
                        'Check the DELETE response before clearing the tracked ID.'
                    );
            }
        }

        // Rule 2: All-optional Zod object/looseObject schemas without .refine()
        if (isSchema && ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
            const method = node.expression.name.text;
            if ((method === 'object' || method === 'looseObject') && node.arguments.length >= 1) {
                const arg = node.arguments[0];
                if (ts.isObjectLiteralExpression(arg) && arg.properties.length > 0) {
                    const propAssignments = arg.properties.filter(ts.isPropertyAssignment);
                    const isTopLevelOptional = (expr) => {
                        const txt = expr.getText(sf).trim();
                        return /\.optional\(\)(\.nullable\(\))?$/.test(txt);
                    };
                    if (
                        propAssignments.length > 0 &&
                        propAssignments.every((p) => isTopLevelOptional(p.initializer)) &&
                        !hasRefineAncestor(node)
                    ) {
                        report(
                            'NO_ALL_OPTIONAL_ZOD',
                            node,
                            `z.${method} has 100% optional fields and no .refine() — empty {} would pass!`
                        );
                    }
                }
            }
        }

        // Rule 3: Bare .toBeLessThan(500) in specs without an exact status assertion in the same block
        if (
            isSpec &&
            ts.isCallExpression(node) &&
            ts.isPropertyAccessExpression(node.expression) &&
            node.expression.name.text === 'toBeLessThan' &&
            node.arguments.length === 1 &&
            node.arguments[0].getText(sf) === '500'
        ) {
            let block = node.parent;
            while (block && !ts.isBlock(block)) block = block.parent;
            const blockText = block ? block.getText(sf) : '';
            const hasExactStatus = /\.(toBe|toContain)\(/.test(blockText.replace(/\.toBeLessThan\(500\)/g, ''));
            if (!hasExactStatus) {
                report(
                    'NO_BARE_LT_500',
                    node,
                    'Bare .toBeLessThan(500) without exact status assertion (passes on 200 OK or 404).'
                );
            }
        }

        // Rule 4: Bare element.isExisting() in iOS screens / E2E
        if (
            isMobileScreenOrE2e &&
            ts.isCallExpression(node) &&
            ts.isPropertyAccessExpression(node.expression) &&
            node.expression.name.text === 'isExisting'
        ) {
            report(
                'NO_BARE_IS_EXISTING',
                node,
                'Use BaseScreen.isDisplayed(selector, timeout) instead of bare .isExisting().'
            );
        }

        // Rule 5: Promise.all() calling single-threaded WDA commands
        if (
            isWdaScope &&
            ts.isCallExpression(node) &&
            ts.isPropertyAccessExpression(node.expression) &&
            node.expression.expression.getText(sf) === 'Promise' &&
            node.expression.name.text === 'all'
        ) {
            const callsWda = containsCallTo(
                node,
                (call) => ts.isPropertyAccessExpression(call.expression) && WDA_METHODS.has(call.expression.name.text)
            );
            if (callsWda) {
                report(
                    'NO_PROMISE_ALL_WDA',
                    node,
                    'Promise.all() against single-threaded WDA — execute WDA queries sequentially.'
                );
            }
        }

        // Rule 6: Raw fetch() outside HttpClient must pass AbortSignal timeout
        if (
            !isHttpClient &&
            ts.isCallExpression(node) &&
            ts.isIdentifier(node.expression) &&
            node.expression.text === 'fetch'
        ) {
            const optsArg = node.arguments[1];
            const hasSignal =
                optsArg &&
                ts.isObjectLiteralExpression(optsArg) &&
                optsArg.properties.some(
                    (p) =>
                        (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) &&
                        p.name.getText(sf) === 'signal'
                );
            if (!hasSignal) {
                report(
                    'NO_RAW_FETCH_WITHOUT_TIMEOUT',
                    node,
                    'Raw fetch() missing `signal: AbortSignal.timeout(30_000)`.'
                );
            }
        }

        // Rule 7: Silent UI -> API fallback inside catch or `if (!tapped...)` in E2E / helpers
        if (
            (rel.startsWith('tests/e2e/') || rel.startsWith('shared/helpers/')) &&
            ts.isIfStatement(node) &&
            /!\s*tapped/i.test(node.expression.getText(sf))
        ) {
            const callsShiftApi = containsCallTo(
                node.thenStatement,
                (call) =>
                    ts.isPropertyAccessExpression(call.expression) &&
                    /shiftsApi\.transitShiftAsContractor/.test(call.expression.getText(sf))
            );
            if (callsShiftApi) {
                report(
                    'NO_SILENT_UI_API_FALLBACK',
                    node,
                    'Silent UI->API fallback (shiftsApi.transitShiftAsContractor inside `if (!tapped)`): fail loudly on missing UI actions.'
                );
            }
        }

        // Rule 8: Zero raw XPath locators in Playwright Web tests / Page Objects
        if (
            rel.startsWith('tests/web/') &&
            ts.isCallExpression(node) &&
            ts.isPropertyAccessExpression(node.expression) &&
            node.expression.name.text === 'locator' &&
            node.arguments.length >= 1 &&
            ts.isStringLiteralLike(node.arguments[0])
        ) {
            const selector = node.arguments[0].text.trim();
            if (selector.startsWith('xpath=') || selector.startsWith('//')) {
                report(
                    'NO_XPATH_IN_WEB',
                    node,
                    `Raw XPath selector "${selector.slice(0, 60)}" in Web code — use Playwright semantic chaining (.filter({ has: ... }), getByRole, getByText).`
                );
            }
        }

        // Rule 9: Zero raw page.* locators directly inside Web *.spec.ts (all selectors belong in Page Objects)
        if (
            rel.startsWith('tests/web/') &&
            isSpec &&
            ts.isCallExpression(node) &&
            ts.isPropertyAccessExpression(node.expression) &&
            node.expression.expression.getText(sf) === 'page' &&
            ['locator', 'getByText', 'getByRole', 'getByPlaceholder', 'getByTestId', 'getByLabel'].includes(
                node.expression.name.text
            )
        ) {
            report(
                'NO_RAW_LOCATORS_IN_WEB_SPEC',
                node,
                `Raw \`page.${node.expression.name.text}(...)\` inside Web spec — move all selectors into the Page Object.`
            );
        }

        // Rule 10: No unscoped page.locator('.ant-table-body tbody tr...') on multi-table Web pages
        if (
            rel.startsWith('tests/web/') &&
            ts.isCallExpression(node) &&
            ts.isPropertyAccessExpression(node.expression) &&
            node.expression.name.text === 'locator' &&
            (node.expression.expression.getText(sf) === 'page' ||
                node.expression.expression.getText(sf) === 'this.page') &&
            node.arguments.length >= 1 &&
            ts.isStringLiteralLike(node.arguments[0]) &&
            /\.ant-table-body\s+tbody\s+tr\b/.test(node.arguments[0].text)
        ) {
            report(
                'NO_UNSCOPED_TABLE_ROWS_IN_WEB',
                node,
                'Unscoped `page.locator(".ant-table-body tbody tr...")` leaks rows across multiple tables — scope to a card/section container.'
            );
        }

        // Rule 11: No hardcoded full-year static date boundaries ('2025-01-01', '2026-12-31', etc.) in specs
        if (isSpec && ts.isStringLiteral(node) && /^20\d{2}-(01-01|12-31)$/.test(node.text)) {
            report(
                'NO_HARDCODED_YEAR_DATES',
                node,
                `Hardcoded static year boundary "${node.text}" in spec — compute date windows dynamically relative to today.`
            );
        }

        // Rule 12: Non-smoke mobile specs must reconcile auth state idempotently in beforeEach(...)
        if (
            rel.startsWith('tests/mobile/') &&
            isSpec &&
            !rel.includes('/smoke/') &&
            ts.isCallExpression(node) &&
            node.expression.getText(sf) === 'beforeEach'
        ) {
            hasBeforeEach = true;
            const checkCall = (inner) => {
                if (
                    ts.isCallExpression(inner) &&
                    ((ts.isIdentifier(inner.expression) &&
                        /^(ensureLoggedIn|isAuthenticated|isGuest|ensureLoggedOut|ensureGuestBaseline|logout)$/.test(
                            inner.expression.text
                        )) ||
                        (ts.isPropertyAccessExpression(inner.expression) &&
                            /^(ensureLoggedIn|isAuthenticated|isGuest|ensureLoggedOut|ensureGuestBaseline|logout)$/.test(
                                inner.expression.name.text
                            )))
                ) {
                    hasBeforeEachAuthGuard = true;
                    return;
                }
                ts.forEachChild(inner, checkCall);
            };
            ts.forEachChild(node, checkCall);
        }

        // Rule 13: Setting process.env.SAVE_SUITE_VIDEO_PATH in a spec requires deleting it in after(...)
        if (
            isSpec &&
            ts.isBinaryExpression(node) &&
            node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
            node.left.getText(sf) === 'process.env.SAVE_SUITE_VIDEO_PATH'
        ) {
            setsSuiteVideoEnv = true;
        }
        if (isSpec && ts.isCallExpression(node) && node.expression.getText(sf) === 'after') {
            const checkDelete = (inner) => {
                if (
                    ts.isDeleteExpression(inner) &&
                    inner.expression.getText(sf) === 'process.env.SAVE_SUITE_VIDEO_PATH'
                ) {
                    deletesSuiteVideoEnvInAfter = true;
                    return;
                }
                ts.forEachChild(inner, checkDelete);
            };
            ts.forEachChild(node, checkDelete);
        }

        // Rule 14: Positive specs must not carry @negative tags and negative specs must not carry @positive tags
        if (
            isSpec &&
            ts.isCallExpression(node) &&
            (node.expression.getText(sf) === 'it' || node.expression.getText(sf) === 'test') &&
            node.arguments.length >= 1 &&
            ts.isStringLiteralLike(node.arguments[0])
        ) {
            const title = node.arguments[0].text;
            if (/\.positive\./.test(rel) && /(?:^|\s)@negative\b/.test(title)) {
                report(
                    'SPEC_POLARITY_TAG_MATCH',
                    node.arguments[0],
                    'Test inside `*.positive.*.spec.ts` must not be tagged `@negative` — move to `*.negative.*.spec.ts` or use `@positive`.'
                );
            }
            if (/\.negative\./.test(rel) && /(?:^|\s)@positive\b/.test(title)) {
                report(
                    'SPEC_POLARITY_TAG_MATCH',
                    node.arguments[0],
                    'Test inside `*.negative.*.spec.ts` must not be tagged `@positive` — move to `*.positive.*.spec.ts` or use `@negative`.'
                );
            }
        }

        // Rule 1b: Per-describe @prod_safe fuzz guard (catches fuzz literals inside @prod_safe block even in mixed files)
        if (
            isSpec &&
            ts.isCallExpression(node) &&
            (node.expression.getText(sf) === 'test.describe' || node.expression.getText(sf) === 'describe')
        ) {
            const descText = node.getText(sf);
            if (
                /@prod_safe(?![a-zA-Z0-9_])/.test(descText) &&
                !/@mutating(?![a-zA-Z0-9_])/.test(descText) &&
                fuzzTokens.some((tok) => descText.includes(tok))
            ) {
                report(
                    'NO_PROD_SAFE_FUZZ',
                    node,
                    '`test.describe` tagged @prod_safe contains SQLi/XSS/traversal/fuzz payloads (move to @mutating block).'
                );
            }
        }

        // Rule 15 & 16: Search/Filter Precision + Security Bypass payload verification in API specs
        if (
            rel.startsWith('tests/api/') &&
            !rel.startsWith('tests/api/infra/') &&
            isSpec &&
            ts.isCallExpression(node) &&
            (node.expression.getText(sf) === 'test' || node.expression.getText(sf) === 'it') &&
            node.arguments.length >= 2
        ) {
            const testBodyText = node.getText(sf);

            // Rule 15: Search tests asserting `.some(...)` (recall) must also verify precision or exact length
            const usesSearchQuery = /\bsearch\s*:/.test(testBodyText);
            const usesRecallOnly = /\.some\s*\(/.test(testBodyText);
            const hasPrecisionCheck =
                /\.every\s*\(|toHaveLength\s*\(|assertSearchRecallAndPrecision|assertSearchPrecision|matchesOrderSearch|\.filter\s*\(|toEqual\s*\(\s*\[/.test(
                    testBodyText
                );
            if (usesSearchQuery && usesRecallOnly && !hasPrecisionCheck) {
                report(
                    'NO_RECALL_ONLY_SEARCH_ASSERT',
                    node,
                    'Search test checks `.some(...)` (recall) without any precision/exclusion check (`.every(...)`, `toHaveLength(...)`, or `assertSearchRecallAndPrecision`).'
                );
            }

            // Rule 16: Negative security search/filter probes allowing HTTP 200 must assert zero-bypass on results
            const hasSecurityBypassPayload = /SECURITY_BYPASS_CASES|LIKE wildcard|' OR 1=1|' OR '1'='1|<script>/.test(
                testBodyText
            );
            const allows200 = /\[\s*200\s*,\s*400\s*\]|toBe\s*\(\s*200\s*\)/.test(testBodyText);
            const inspectsResults =
                /toHaveLength\s*\(|assertSecurityBypass|extractRawResults|\.every\s*\(|\.results\b|\.length\b/.test(
                    testBodyText
                );
            if (/\.negative\./.test(rel) && hasSecurityBypassPayload && allows200 && !inspectsResults) {
                report(
                    'NO_SECURITY_BYPASS_STATUS_ONLY',
                    node,
                    'Negative security/wildcard probe allows HTTP 200 without verifying results length/content (a filter bypass returning 200 with all rows would pass!).'
                );
            }
        }

        // Rule 17 (AP-003): Web specs/Page Objects must not use UTC month/year for local browser calendars
        if (
            rel.startsWith('tests/web/') &&
            ts.isCallExpression(node) &&
            ts.isPropertyAccessExpression(node.expression) &&
            (node.expression.name.text === 'getUTCMonth' || node.expression.name.text === 'getUTCFullYear')
        ) {
            report(
                'NO_UTC_DATE_METHODS_IN_WEB_SPEC',
                node,
                `Avoid \`${node.expression.name.text}()\` in Playwright Web tests/Page Objects — browser calendars use local timezone (use \`getMonth()\` / \`getFullYear()\` instead). See config/qa-anti-patterns.json (AP-003).`
            );
        }

        // Rule 18 (AP-004): Web specs must use web-first `expect(locator).toHaveValue()` instead of snapshot `inputValue()`
        if (
            rel.startsWith('tests/web/') &&
            isSpec &&
            ts.isCallExpression(node) &&
            node.expression.getText(sf) === 'expect' &&
            node.arguments.length >= 1
        ) {
            const argText = node.arguments[0].getText(sf);
            if (/\.(inputValue|getSearchInputValue)\s*\(\s*\)/.test(argText)) {
                report(
                    'NO_NON_RETRYING_INPUT_VALUE_ASSERT',
                    node,
                    'Avoid non-retrying `expect(await ...inputValue())` in Web specs — use web-first `await expect(locator).toHaveValue(...)`. See config/qa-anti-patterns.json (AP-004).'
                );
            }
        }

        // Rule 19 (AP-001): Prevent silent non-retrying `isVisible()` early-return skips in verification helpers
        if (
            rel.startsWith('tests/web/') &&
            (ts.isMethodDeclaration(node) || ts.isFunctionDeclaration(node)) &&
            node.name &&
            /Verify|Assert/i.test(node.name.getText(sf)) &&
            node.body
        ) {
            const bodyText = node.body.getText(sf);
            if (/if\s*\(\s*!\s*\(\s*await\s+[^)]*\.isVisible\s*\(/.test(bodyText)) {
                report(
                    'NO_SILENT_IS_VISIBLE_SKIP_IN_WEB',
                    node,
                    'Verification method uses non-retrying `if (!(await ...isVisible()))` early return — assert visibility explicitly or gate on deterministic API state. See config/qa-anti-patterns.json (AP-001).'
                );
            }
        }

        // Rule 20 (AP-009): Prevent async `page.on('response' | 'request', async ...)` listeners that race with assertions
        if (rel.startsWith('tests/web/')) {
            if (
                ts.isVariableDeclaration(node) &&
                ts.isIdentifier(node.name) &&
                node.initializer &&
                (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer)) &&
                node.initializer.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)
            ) {
                asyncHandlerNames.add(node.name.text);
            }
            if (
                ts.isFunctionDeclaration(node) &&
                node.name &&
                node.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)
            ) {
                asyncHandlerNames.add(node.name.text);
            }
            if (
                ts.isCallExpression(node) &&
                ts.isPropertyAccessExpression(node.expression) &&
                node.expression.name.text === 'on' &&
                node.arguments.length >= 2 &&
                ts.isStringLiteral(node.arguments[0]) &&
                (node.arguments[0].text === 'response' || node.arguments[0].text === 'request')
            ) {
                const handler = node.arguments[1];
                const isInlineAsync =
                    (ts.isArrowFunction(handler) || ts.isFunctionExpression(handler)) &&
                    Boolean(handler.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword));
                const isNamedAsync = ts.isIdentifier(handler) && asyncHandlerNames.has(handler.text);
                if (isInlineAsync || isNamedAsync) {
                    report(
                        'NO_ASYNC_PAGE_EVENT_LISTENER',
                        node,
                        `Avoid async \`page.on('${node.arguments[0].text}', async ...)\` listener — Playwright does not await event handlers, causing silent race conditions on assertions. Use a synchronous listener or \`page.waitForResponse()\`. See config/qa-anti-patterns.json (AP-009).`
                    );
                }
            }
        }

        // Rule 21: NO_AMBIGUOUS_STATUS_ARRAY (AP-014) — forbid expect([400, 409] | [200, 204] | ...).toContain(*.status)
        if (
            isSpec &&
            !LEGACY_AMBIGUOUS_STATUS_ALLOWLIST.has(rel) &&
            ts.isCallExpression(node) &&
            ts.isPropertyAccessExpression(node.expression) &&
            node.expression.name.text === 'toContain' &&
            ts.isCallExpression(node.expression.expression) &&
            ts.isIdentifier(node.expression.expression.expression) &&
            node.expression.expression.expression.text === 'expect' &&
            node.expression.expression.arguments.length >= 1 &&
            ts.isArrayLiteralExpression(node.expression.expression.arguments[0]) &&
            node.arguments.length >= 1
        ) {
            const arrElts = node.expression.expression.arguments[0].elements;
            const argText = node.arguments[0].getText(sf);
            if (arrElts.length >= 2 && arrElts.every((e) => ts.isNumericLiteral(e)) && /\.status\b/.test(argText)) {
                const nums = arrElts.map((e) => Number(e.text));
                const isAmbiguousPair =
                    (nums.includes(200) && nums.includes(204)) ||
                    (nums.includes(400) && nums.includes(409)) ||
                    (nums.includes(400) && nums.includes(404)) ||
                    (nums.includes(400) && nums.includes(403));
                if (isAmbiguousPair) {
                    report(
                        'NO_AMBIGUOUS_STATUS_ARRAY',
                        node,
                        `Ambiguous HTTP status array [${nums.join(', ')}] in .toContain(${argText}) masks regressions. Pin the exact expected status code. See config/qa-anti-patterns.json (AP-014).`
                    );
                }
            }
        }

        // Rule 22: NO_TRIVIAL_TRUE_POLL_UNTIL (AP-015) — forbid pollUntil(async () => true, ...)
        if (
            isSpec &&
            ts.isCallExpression(node) &&
            ts.isIdentifier(node.expression) &&
            node.expression.text === 'pollUntil' &&
            node.arguments.length >= 1
        ) {
            const cb = node.arguments[0];
            if (ts.isArrowFunction(cb) || ts.isFunctionExpression(cb)) {
                const isLiteralTrueBody = cb.body.kind === ts.SyntaxKind.TrueKeyword;
                const isSingleReturnTrue =
                    ts.isBlock(cb.body) &&
                    cb.body.statements.length === 1 &&
                    ts.isReturnStatement(cb.body.statements[0]) &&
                    cb.body.statements[0].expression?.kind === ts.SyntaxKind.TrueKeyword;
                if (isLiteralTrueBody || isSingleReturnTrue) {
                    report(
                        'NO_TRIVIAL_TRUE_POLL_UNTIL',
                        node,
                        'pollUntil(() => true, ...) returns immediately on tick 0 and provides zero wait/settle window. Poll a real condition instead. See config/qa-anti-patterns.json (AP-015).'
                    );
                }
            }
        }

        // Rule 23: NO_CONDITIONAL_ASSERT_IN_PAGE_OBJECT (AP-021) — forbid hedging `if (await ...isEnabled()...)` inside `assert*()` methods of Web Page Objects
        if (
            rel.includes('/pages/') &&
            rel.endsWith('.ts') &&
            ts.isMethodDeclaration(node) &&
            node.name &&
            ts.isIdentifier(node.name) &&
            node.name.text.startsWith('assert') &&
            node.body
        ) {
            const bodyText = node.body.getText(sf);
            if (
                /\bif\s*\([\s\S]*?(?:isEnabled|isVisible)\s*\(\s*\)[\s\S]*?\)\s*\{[\s\S]*?\}\s*else\s*\{/.test(bodyText)
            ) {
                report(
                    'NO_CONDITIONAL_ASSERT_IN_PAGE_OBJECT',
                    node,
                    `Page Object method \`${node.name.text}()\` uses an \`if/else\` branch around \`isEnabled()/isVisible()\`, masking the real UI contract. Pin one deterministic assertion instead. See config/qa-anti-patterns.json (AP-021).`
                );
            }
        }

        // Rule 24: NEGATIVE_CREATE_CLEANUP_GUARD (AP-007) — require safety-net cleanup tracking for `createCampaignRaw` calls in negative API specs
        if (
            isSpec &&
            rel.endsWith('.negative.api.spec.ts') &&
            ts.isCallExpression(node) &&
            ts.isPropertyAccessExpression(node.expression) &&
            node.expression.name.text === 'createCampaignRaw'
        ) {
            let block = node.parent;
            while (block && !ts.isBlock(block)) block = block.parent;
            const blockText = block ? block.getText(sf) : '';
            if (
                !/\b(?:trackUnexpectedCreatedId|registerCampaignCleanup|cleanup\.register|deleteCampaignRaw)\b/.test(
                    blockText
                )
            ) {
                report(
                    'NEGATIVE_CREATE_CLEANUP_GUARD',
                    node,
                    'Negative API probe calling `createCampaignRaw(...)` must register a safety-net cleanup guard (`trackUnexpectedCreatedId`) before asserting 4xx so regressions returning 201 do not leak records. See config/qa-anti-patterns.json (AP-007).'
                );
            }
        }

        ts.forEachChild(node, visit);
    };

    const asyncHandlerNames = new Set();
    let hasBeforeEach = false;
    let hasBeforeEachAuthGuard = false;
    let setsSuiteVideoEnv = false;
    let deletesSuiteVideoEnvInAfter = false;
    visit(sf);

    if (setsSuiteVideoEnv && !deletesSuiteVideoEnvInAfter) {
        report(
            'NO_LEAKED_SAVE_SUITE_VIDEO_PATH',
            sf,
            'Spec assigns `process.env.SAVE_SUITE_VIDEO_PATH` without `delete process.env.SAVE_SUITE_VIDEO_PATH` inside `after(...)`.'
        );
    }

    if (rel.startsWith('tests/mobile/') && isSpec && !rel.includes('/smoke/')) {
        if (!hasBeforeEach || !hasBeforeEachAuthGuard) {
            report(
                'MOBILE_BEFORE_EACH_AUTH_GUARD',
                sf,
                'Non-smoke mobile spec must define `beforeEach(...)` with idempotent auth reconciliation (`ensureLoggedIn`, `isAuthenticated`, `isGuest`, `ensureLoggedOut`, or `logout`).'
            );
        }
    }
}

function getChangedTsFiles() {
    try {
        const status = execFileSync('git', ['status', '--porcelain=v1', '-uall'], {
            cwd: root,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        const out = [];
        for (const line of status.split(/\r?\n/)) {
            if (!line.trim()) continue;
            const code = line.slice(0, 2);
            if (code.includes('D')) continue;
            let rel = line.slice(3).trim();
            if (rel.includes(' -> ')) rel = rel.split(' -> ')[1].trim();
            if (rel.startsWith('"') && rel.endsWith('"')) rel = rel.slice(1, -1);
            if (!(rel.endsWith('.ts') || rel.endsWith('.mjs'))) continue;
            if (rel.includes('node_modules/') || rel.includes('dist/') || rel.startsWith('.')) continue;
            const full = path.join(root, rel);
            if (fs.existsSync(full) && fs.statSync(full).isFile()) {
                out.push(full);
            }
        }
        return out;
    } catch (err) {
        console.warn(`[audit:tests] git status check skipped: ${err instanceof Error ? err.message : String(err)}`);
        return [];
    }
}

const rawArgs = process.argv.slice(2);
const changedOnly = rawArgs.includes('--changed');
const stagedOnly = rawArgs.includes('--staged');
const cliTargets = rawArgs.filter((a) => a !== '--changed' && a !== '--staged');
const readStaged = (rel) =>
    execFileSync('git', ['show', `:${rel}`], { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
const specContentBaseline = JSON.parse(
    stagedOnly ? readStaged(SPEC_CONTENT_BASELINE) : fs.readFileSync(path.join(root, SPEC_CONTENT_BASELINE), 'utf8')
);

let files;
if (stagedOnly) {
    files = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMRT', '-z'], {
        cwd: root,
        encoding: 'utf8',
    })
        .split('\0')
        .filter((rel) => rel.endsWith('.ts') || rel.endsWith('.mjs'))
        .map((rel) => path.join(root, rel));
} else if (changedOnly) {
    files = getChangedTsFiles();
    if (files.length === 0) {
        console.log('[audit:tests] OK — 0 changed TS/MJS files to audit.');
        process.exit(0);
    }
} else {
    const scanRoots =
        cliTargets.length > 0
            ? cliTargets.map((t) => path.resolve(process.cwd(), t))
            : DEFAULT_SCAN_ROOTS.map((d) => path.join(root, d));
    files = scanRoots.flatMap((r) => walkTsFiles(r));
}
const violations = [];
const isFullScan = !stagedOnly && !changedOnly && cliTargets.length === 0;
const remainingByFile = isFullScan ? new Map() : null;

if (stagedOnly) {
    const headRef = `HEAD:${SPEC_CONTENT_BASELINE}`;
    const headEntry = execFileSync('git', ['cat-file', '--batch-check'], {
        cwd: root,
        encoding: 'utf8',
        input: `${headRef}\n`,
    }).trim();
    const headBaseline =
        headEntry === `${headRef} missing`
            ? {}
            : JSON.parse(
                  execFileSync('git', ['show', headRef], {
                      cwd: root,
                      encoding: 'utf8',
                      maxBuffer: 16 * 1024 * 1024,
                  })
              );
    checkFrozenSpecBaseline(headBaseline, specContentBaseline, violations);
}

for (const file of files) {
    const sourceText = stagedOnly ? readStaged(path.relative(root, file)) : fs.readFileSync(file, 'utf8');
    auditFile(file, sourceText, violations, specContentBaseline, remainingByFile);
}

if (remainingByFile) {
    for (const [rel, fps] of Object.entries(specContentBaseline)) {
        if (!Array.isArray(fps) || fps.length === 0) continue;
        if (!remainingByFile.has(rel)) {
            violations.push({
                rule: 'SPEC_BASELINE_STALE',
                file: SPEC_CONTENT_BASELINE,
                line: 1,
                message: `Baseline entry for missing file "${rel}" (${fps.length} fingerprint(s)) must be removed.`,
            });
            continue;
        }
        const remaining = remainingByFile.get(rel);
        if (remaining.length > 0) {
            violations.push({
                rule: 'SPEC_BASELINE_STALE',
                file: SPEC_CONTENT_BASELINE,
                line: 1,
                message: `Baseline for "${rel}" has ${remaining.length} stale fingerprint(s) after cleanup; remove them.`,
            });
        }
    }
}

if (violations.length > 0) {
    console.error(`[audit:tests] FAILED — ${violations.length} guardrail violation(s) found:\n`);
    for (const v of violations) {
        console.error(`  [${v.rule}] ${v.file}:${v.line} — ${v.message}`);
    }
    process.exit(1);
}

console.log(`[audit:tests] OK — audited ${files.length} files, zero AST guardrail violations.`);
