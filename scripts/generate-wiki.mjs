import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const wikiDir = path.join(root, 'wiki');
const checkMode = process.argv.includes('--check');

const PRODUCTS = [
    {
        id: 'ds',
        title: 'До Справи (DS) — QA Wiki',
        description:
            'Автогенерована документація автотестів екосистеми **До Справи (DS)**: Backend API, Cross-System E2E, Mobile iOS DS, CRM/HR Web.',
        domains: ['DS API', 'DS E2E', 'DS', 'DS CRM Web', 'DS HR Web', 'Infra'],
        includeNotifBaseline: true,
        sections: [
            {
                slug: 'API-Tests',
                title: 'API Tests — До Справи (DS)',
                rootDir: 'tests/api/ds',
                intro: 'Швидкі headless API-тести DS на Playwright + Zod v4. Не потребують iPhone.',
            },
            {
                slug: 'E2E-Tests',
                title: 'E2E Cross-System Tests — До Справи (DS)',
                rootDir: 'tests/e2e/ds',
                intro: 'Наскрізні інтеграційні сценарії DS, що поєднують API кабінетів HR/CRM із реальним iPhone (WDIO + Appium XCUITest).',
            },
            {
                slug: 'Mobile-Tests',
                title: 'Mobile iOS Tests — До Справи (DS)',
                rootDir: 'tests/mobile/ds/specs',
                intro: 'Нативні UI-тести додатку До Справи (`com.towork`) на реальному iPhone (TestFlight).',
            },
            {
                slug: 'Web-CRM-Tests',
                title: 'Web Tests — DS CRM Cabinet',
                rootDir: 'tests/web/ds/crm/specs',
                intro: 'Playwright Web UI тести DS CRM-кабінету менеджера / агента.',
            },
            {
                slug: 'Web-HR-Tests',
                title: 'Web Tests — DS HR Cabinet',
                rootDir: 'tests/web/ds/hr/specs',
                intro: 'Playwright Web UI тести DS HR / Бізнес-порталу.',
            },
        ],
    },
    {
        id: 'dsb',
        title: 'До Справи Бізнес (DSB) — QA Wiki',
        description:
            'Автогенерована документація автотестів екосистеми **До Справи Бізнес (DSB)**: Backend API, CRM Web та Mobile iOS DSB (`ua.com.dospravy.business.app`).',
        domains: ['DSB', 'DSB API', 'DSB E2E', 'DSB CRM Web', 'DSB HR Web'],
        includeNotifBaseline: false,
        sections: [
            {
                slug: 'API-Tests',
                title: 'API Tests — До Справи Бізнес (DSB)',
                rootDir: 'tests/api/dsb',
                intro: 'Headless API-тести для DSB (зміни магазинів, Partner ECC, дашборд, білінг та рахунки).',
            },
            {
                slug: 'E2E-Tests',
                title: 'E2E Cross-System Tests — До Справи Бізнес (DSB)',
                rootDir: 'tests/e2e/dsb',
                intro: 'Наскрізні інтеграційні сценарії DSB (API + iOS DSB).',
            },
            {
                slug: 'Web-CRM-Tests',
                title: 'Web Tests — DSB CRM Cabinet',
                rootDir: 'tests/web/dsb/crm/specs',
                intro: 'Playwright Web UI тести DSB CRM-кабінету (оплати та рахунки, дашборд).',
            },
            {
                slug: 'Web-HR-Tests',
                title: 'Web Tests — DSB HR Cabinet',
                rootDir: 'tests/web/dsb/hr/specs',
                intro: 'Playwright Web UI тести DSB HR / Бізнес-порталу.',
            },
            {
                slug: 'Mobile-Tests',
                title: 'Mobile iOS Tests — До Справи Бізнес (DSB)',
                rootDir: 'tests/mobile/dsb/specs',
                intro: 'Нативні UI-тести додатку До Справи Бізнес (`ua.com.dospravy.business.app`) на реальному iPhone (TestFlight).',
            },
        ],
    },
];

function findFeatureFoldersWithSpecs(absRootDir, section = {}) {
    if (!fs.existsSync(absRootDir)) return [];
    const folders = [];
    for (const entry of fs.readdirSync(absRootDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        if (section.includeFeatures && !section.includeFeatures.includes(entry.name)) continue;
        if (section.excludeFeatures && section.excludeFeatures.includes(entry.name)) continue;
        const full = path.join(absRootDir, entry.name);
        const hasSpec = fs.readdirSync(full).some((f) => f.endsWith('.spec.ts'));
        if (hasSpec) {
            folders.push({ name: entry.name, absPath: full });
        }
    }
    return folders.sort((a, b) => a.name.localeCompare(b.name));
}

function demoteHeadings(markdown) {
    let inCodeFence = false;
    return markdown
        .trim()
        .split('\n')
        .map((line) => {
            if (line.trim().startsWith('```')) {
                inCodeFence = !inCodeFence;
                return line;
            }
            if (!inCodeFence && line.startsWith('#')) {
                return `#${line}`;
            }
            return line;
        })
        .join('\n');
}

function loadRegistrySummary() {
    const regPath = path.join(root, 'docs', 'test-registry.json');
    if (!fs.existsSync(regPath)) return null;
    try {
        return JSON.parse(fs.readFileSync(regPath, 'utf8'));
    } catch {
        return null;
    }
}

const reg = loadRegistrySummary();
const missingReadmes = [];
const generatedFiles = new Map(); // relative path under wiki/ -> content

for (const product of PRODUCTS) {
    const activeSections = [];

    for (const sec of product.sections) {
        const absSectionDir = path.join(root, sec.rootDir);
        const featureFolders = findFeatureFoldersWithSpecs(absSectionDir, sec);
        if (featureFolders.length === 0) continue;

        activeSections.push({
            ...sec,
            featureCount: featureFolders.length,
            features: featureFolders.map((f) => f.name),
        });

        const lines = [
            `# ${sec.title}`,
            '',
            `> Auto-generated from \`${sec.rootDir}/*/README.md\`. Do not edit directly — update the feature \`README.md\` and run \`npm run wiki:sync\`.`,
            '',
            sec.intro,
            '',
            '## Зміст',
            '',
            ...featureFolders.map((f) => `- [\`${f.name}\`](#${f.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')})`),
            '',
            '---',
            '',
        ];

        for (const folder of featureFolders) {
            const readmePath = path.join(folder.absPath, 'README.md');
            const relFolder = path.relative(root, folder.absPath).split(path.sep).join('/');
            if (!fs.existsSync(readmePath)) {
                missingReadmes.push(`${relFolder}/README.md`);
                continue;
            }
            const raw = fs.readFileSync(readmePath, 'utf8');
            lines.push(
                `<a id="${folder.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}"></a>`,
                '',
                demoteHeadings(raw),
                '',
                '---',
                ''
            );
        }

        generatedFiles.set(`${product.id}/${sec.slug}.md`, `${lines.join('\n').trim()}\n`);
    }

    let hasNotifBaseline = false;
    if (product.includeNotifBaseline) {
        const notifBaselinePath = path.join(root, 'docs', 'shift-lifecycle-notifications-baseline.md');
        if (fs.existsSync(notifBaselinePath)) {
            hasNotifBaseline = true;
            const rawNotif = fs.readFileSync(notifBaselinePath, 'utf8').trim();
            generatedFiles.set(
                `${product.id}/Notifications-Baseline.md`,
                `> Synced from \`docs/shift-lifecycle-notifications-baseline.md\` via \`npm run wiki:sync\`.\n\n${rawNotif}\n`
            );
        }
    }

    const domainCounts = product.domains
        .map((d) => [d, reg?.summary?.byDomain?.[d] ?? 0])
        .filter(([, count]) => count > 0);
    const productTotal = domainCounts.reduce((acc, [, c]) => acc + c, 0);

    const homeLines = [
        `# ${product.title}`,
        '',
        `> ${product.description} Щоб оновити після змін у тестах або \`README.md\`, виконайте \`npm run wiki:sync\`.`,
        '',
        '## Статистика покриття',
        '',
        `- **Автотестів (${product.id.toUpperCase()}):** ${productTotal}`,
        `- **По доменах:** ${domainCounts.map(([k, v]) => `${k}: ${v}`).join(' | ') || 'none'}`,
        '- **Загальний реєстр тест-кейсів:** [`docs/test-registry.md`](../../docs/test-registry.md)',
        '',
        '## Розділи Wiki',
        '',
        '| Розділ | Фічі | Опис |',
        '| :--- | :--- | :--- |',
        ...activeSections.map(
            (s) => `| [${s.title}](./${s.slug}.md) | ${s.features.map((f) => `\`${f}\``).join(', ')} | ${s.intro} |`
        ),
        ...(hasNotifBaseline
            ? [
                  '| [Notifications & Push Baseline](./Notifications-Baseline.md) | `shift-lifecycle` | Еталон сповіщень HR/CRM та пушів основного флоу зміни |',
              ]
            : []),
        '',
        '## Основні команди запуску',
        '',
        '| Задача | Команда |',
        '| :--- | :--- |',
        '| Запустити конкретний тест на `dev` (дані залишаються для перегляду) | `npm run run:tests -- --env=dev --spec=<path>` |',
        '| Запустити тест із автовидаленням контрактора й ордера | `npm run run:tests -- --env=dev --cleanup --spec=<path>` |',
        `| Запуск smoke-тестів (${product.id.toUpperCase()}) | \`npm run test:${product.id}:smoke\` |`,
        '| Оновити реєстр тестів та Wiki | `npm run registry:sync && npm run wiki:sync` |',
        '| Відкрити Allure-звіт | `npm run report:generate && npm run report:open` |',
        '',
    ];

    if (product.id === 'ds') {
        homeLines.push(
            '## Централізовані таймінги тестів змін (`config/shiftTestConfig.ts`)',
            '',
            '- `SHIFT_START_OFFSET_MINUTES` (дефолт `5`) — через скільки хвилин від поточного часу стартує зміна.',
            '- `SHIFT_DURATION_HOURS` (дефолт `4`) — планова тривалість зміни.',
            '- `SHIFT_DAYS_COUNT` (дефолт `1`) — кількість днів (сьогодні / багатоденні сценарії).',
            '- `SHIFT_WORK_HOLD_SECONDS` (дефолт `15`) — скільки секунд контрактор перебуває на зміні перед завершенням.',
            '- `CLEANUP_AFTER_TEST` (дефолт `false`; вмикається через `--cleanup`) — чи видаляти контрактора й ордер після тесту.',
            ''
        );
    }

    generatedFiles.set(`${product.id}/Home.md`, `${homeLines.join('\n').trim()}\n`);
}

// Root wiki/README.md router
const rootWikiLines = [
    '# APPDS — QA Wiki Index',
    '',
    '> Окремі Wiki для кожного продукту екосистеми. Автогенеруються командою `npm run wiki:sync`.',
    '',
    '| Продукт | Wiki | Опис |',
    '| :--- | :--- | :--- |',
    '| **До Справи (DS)** | [`wiki/ds/Home.md`](./ds/Home.md) | API, Cross-System E2E, Mobile iOS DS, CRM/HR Web, Notifications Baseline |',
    '| **До Справи Бізнес (DSB)** | [`wiki/dsb/Home.md`](./dsb/Home.md) | Mobile iOS DSB (`ua.com.dospravy.business.app`) |',
    '',
];
generatedFiles.set('README.md', `${rootWikiLines.join('\n').trim()}\n`);

if (missingReadmes.length > 0) {
    console.error('[wiki] Missing required feature README.md files:');
    for (const m of missingReadmes) {
        console.error(`  - ${m}`);
    }
    process.exit(1);
}

if (checkMode) {
    const drifted = [];
    for (const [relPath, expectedContent] of generatedFiles.entries()) {
        const target = path.join(wikiDir, relPath);
        const actual = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
        if (actual !== expectedContent) {
            drifted.push(`wiki/${relPath}`);
        }
    }
    if (drifted.length > 0) {
        console.error(`[wiki:check] Out of date: ${drifted.join(', ')}. Run \`npm run wiki:sync\`.`);
        process.exit(1);
    }
    console.log(`[wiki:check] OK — ${generatedFiles.size} wiki pages (ds + dsb) and all feature READMEs verified.`);
    process.exit(0);
}

// Clean legacy root-level .md files before writing fresh split wiki
if (fs.existsSync(wikiDir)) {
    for (const entry of fs.readdirSync(wikiDir, { withFileTypes: true })) {
        if (entry.isFile() && entry.name.endsWith('.md')) {
            fs.unlinkSync(path.join(wikiDir, entry.name));
        }
    }
}

for (const [relPath, content] of generatedFiles.entries()) {
    const target = path.join(wikiDir, relPath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, 'utf8');
}
console.log(`[wiki:sync] Generated ${generatedFiles.size} wiki pages in wiki/ds/ and wiki/dsb/.`);
