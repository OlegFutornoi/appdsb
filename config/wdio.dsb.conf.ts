import { createWdioConfig } from './wdio.base.conf.js';

export const config = createWdioConfig({
    appName: 'DSB',
    bundleIdEnvKey: 'DSB_BUNDLE_ID',
    specs: ['../tests/mobile/dsb/specs/**/*.spec.ts'],
    mochaTimeout: 300000,
});
