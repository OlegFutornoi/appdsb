import { createWdioConfig } from './wdio.base.conf.js';

const base = createWdioConfig({
    appName: 'DS',
    bundleIdEnvKey: 'DS_BUNDLE_ID',
    specs: ['../tests/e2e/**/*.e2e.spec.ts'],
});

export const config = {
    ...base,
    mochaOpts: {
        ...base.mochaOpts,
        // Cross-system E2E includes real iPhone registration, multi-shift flows (up to 3 shifts), and backend sync
        timeout: 600000,
    },
};
