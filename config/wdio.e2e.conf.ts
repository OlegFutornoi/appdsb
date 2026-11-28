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
        // Cross-system E2E includes real iPhone login, shift hold (configurable up to minutes), and backend sync
        timeout: 300000,
    },
};
