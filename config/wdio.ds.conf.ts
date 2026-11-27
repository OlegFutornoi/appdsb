import { createWdioConfig } from './wdio.base.conf.js';

export const config = createWdioConfig({
    appName: 'DS',
    bundleIdEnvKey: 'DS_BUNDLE_ID',
    specs: ['../tests/mobile/ds/specs/**/*.spec.ts'],
});
