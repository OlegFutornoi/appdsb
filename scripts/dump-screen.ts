import fs from 'node:fs';
import path from 'node:path';
import { remote } from 'webdriverio';
import { requireMobileEnv } from '../config/env.js';
import { compressIosXml } from './compress-ios-xml.js';

const appArg = (process.argv[2] || 'ds').toLowerCase();
if (appArg !== 'ds' && appArg !== 'dsb') {
    console.error('Usage: tsx scripts/dump-screen.ts <ds|dsb> [screen-name]');
    process.exit(1);
}

const screenLabel = (process.argv[3] || 'screen').replace(/[^a-zA-Z0-9_-]/g, '_');
const env = requireMobileEnv();
const bundleId = appArg === 'ds' ? env.DS_BUNDLE_ID : env.DSB_BUNDLE_ID;

if (!bundleId) {
    console.error(`Missing ${appArg.toUpperCase()}_BUNDLE_ID in .env`);
    process.exit(1);
}

const capabilities: Record<string, unknown> = {
    platformName: 'iOS',
    'appium:automationName': 'XCUITest',
    'appium:deviceName': env.IOS_DEVICE_NAME,
    'appium:platformVersion': env.IOS_PLATFORM_VERSION,
    'appium:udid': env.IOS_UDID,
    'appium:bundleId': bundleId,
    'appium:noReset': true,
    'appium:useNewWDA': false,
    'appium:wdaLaunchTimeout': 120000,
    'appium:wdaConnectionTimeout': 120000,
    'appium:showXcodeLog': env.SHOW_XCODE_LOG,
};

if (env.XCODE_ORG_ID) {
    capabilities['appium:xcodeOrgId'] = env.XCODE_ORG_ID;
    capabilities['appium:xcodeSigningId'] = env.XCODE_SIGNING_ID;
}
if (env.WDA_BUNDLE_ID) {
    capabilities['appium:updatedWDABundleId'] = env.WDA_BUNDLE_ID;
}

const dumpsDir = path.resolve(process.cwd(), 'dumps');
fs.mkdirSync(dumpsDir, { recursive: true });

console.log(
    `Connecting to Appium (${env.APPIUM_HOST}:${env.APPIUM_PORT}) for ${appArg.toUpperCase()} (${bundleId})...`
);
console.log('Make sure Appium is running (`npm run appium`) in another terminal.');

const client = await remote({
    hostname: env.APPIUM_HOST,
    port: env.APPIUM_PORT,
    path: '/',
    logLevel: 'error',
    capabilities,
});

try {
    // Wait briefly if splash screen (LaunchImage) is still transitioning to the main UI
    await client
        .waitUntil(
            async () => {
                const src = await client.getPageSource();
                return (
                    !src.includes('name="LaunchImage"') ||
                    src.includes('XCUIElementTypeButton') ||
                    src.includes('XCUIElementTypeTextField')
                );
            },
            { timeout: 10000, interval: 500 }
        )
        .catch(() => undefined);

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const baseName = `${appArg}-${screenLabel}-${timestamp}`;
    const xmlPath = path.join(dumpsDir, `${baseName}.xml`);
    const compactPath = path.join(dumpsDir, `${baseName}.compact.txt`);
    const pngPath = path.join(dumpsDir, `${baseName}.png`);

    // WDA is single-threaded — query page source and screenshot sequentially (never Promise.all)
    const source = await client.getPageSource();
    const screenshot = await client.takeScreenshot();
    const compressed = compressIosXml(source);

    fs.writeFileSync(xmlPath, source, 'utf8');
    fs.writeFileSync(compactPath, compressed.compact, 'utf8');
    fs.writeFileSync(pngPath, Buffer.from(screenshot, 'base64'));

    console.log(`Saved Compact:    ${compactPath} (${compressed.nodeCount} nodes, -${compressed.savedPercent}% size)`);
    console.log(`Saved XML:        ${xmlPath}`);
    console.log(`Saved Screenshot: ${pngPath}`);
} finally {
    await client.deleteSession();
}
