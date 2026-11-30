import fs from 'node:fs';

// Usage: PW_JSON_REPORT=1 npm run test:api && node scripts/slowest-tests.mjs [topN]
const file = 'test-results/report.json';
const top = Number(process.argv[2]) || 15;
if (!fs.existsSync(file)) {
    console.error(`[slowest] ${file} not found. Run tests with PW_JSON_REPORT=1 first.`);
    process.exit(1);
}
const report = JSON.parse(fs.readFileSync(file, 'utf8'));
const rows = [];
const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
        for (const t of spec.tests ?? []) {
            const ms = (t.results ?? []).reduce((a, r) => a + r.duration, 0);
            rows.push({ ms, title: spec.title, file: spec.file });
        }
    }
    (suite.suites ?? []).forEach(walk);
};
(report.suites ?? []).forEach(walk);
rows.sort((a, b) => b.ms - a.ms);
for (const r of rows.slice(0, top)) console.log(`${(r.ms / 1000).toFixed(1).padStart(7)}s  ${r.title}  (${r.file})`);
