import { createWdioConfig } from './wdio.base.conf.js';

/**
 * Cross-system E2E configuration (DS <-> DSB <-> Manager Admin API/Web).
 * Starts with DS active; switch between DS and DSB mid-test using activateApp() from @shared/helpers/appLifecycle.
 */
export const config = createWdioConfig({
    appName: 'DS',
    bundleIdEnvKey: 'DS_BUNDLE_ID',
    specs: ['../e2e/specs/**/*.spec.ts'],
});
