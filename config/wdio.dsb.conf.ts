import { createWdioConfig } from './wdio.base.conf.js';

export const config = createWdioConfig({
    appName: 'DSB',
    bundleIdEnvKey: 'DSB_BUNDLE_ID',
    specs: ['../DSB/specs/**/*.spec.ts'],
});
