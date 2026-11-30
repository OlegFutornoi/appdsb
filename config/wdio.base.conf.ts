import allure from '@wdio/allure-reporter';
import { driver } from '@wdio/globals';
import { requireMobileEnv } from './env.js';

export interface AppConfigOptions {
    appName: 'DS' | 'DSB';
    bundleIdEnvKey: 'DS_BUNDLE_ID' | 'DSB_BUNDLE_ID';
    specs: string[];
}

export function createWdioConfig(options: AppConfigOptions): WebdriverIO.Config {
    const env = requireMobileEnv();
    const bundleId = env[options.bundleIdEnvKey];

    if (!bundleId) {
        throw new Error(
            `Missing ${options.bundleIdEnvKey} in .env for ${options.appName}. ` +
                `Set it to the TestFlight app Bundle ID before running tests.`
        );
    }

    const capabilities: Record<string, unknown> = {
        platformName: 'iOS',
        'appium:automationName': 'XCUITest',
        'appium:deviceName': env.IOS_DEVICE_NAME,
        'appium:platformVersion': env.IOS_PLATFORM_VERSION,
        'appium:udid': env.IOS_UDID,
        'appium:bundleId': bundleId,
        // Preserve TestFlight installation and avoid uninstalling the app
        'appium:noReset': true,
        'appium:useNewWDA': false,
        'appium:newCommandTimeout': 240,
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

    return {
        runner: 'local',
        hostname: env.APPIUM_HOST,
        port: env.APPIUM_PORT,
        specs: options.specs,
        maxInstances: 1,
        capabilities: [capabilities],
        logLevel: 'warn',
        bail: 0,
        waitforTimeout: 15000,
        connectionRetryTimeout: 180000,
        connectionRetryCount: 2,
        services: [
            [
                'appium',
                {
                    args: {
                        address: env.APPIUM_HOST,
                        port: env.APPIUM_PORT,
                        relaxedSecurity: true,
                    },
                    logPath: './logs',
                },
            ],
        ],
        framework: 'mocha',
        reporters: [
            'spec',
            [
                'allure',
                {
                    outputDir: 'allure-results',
                    disableWebdriverStepsReporting: true,
                    disableWebdriverScreenshotsReporting: false,
                    addConsoleLogs: true,
                },
            ],
        ],
        mochaOpts: {
            ui: 'bdd',
            timeout: 120000,
            ...(env.TEST_ENV === 'prod' && process.env.ALLOW_PROD_MUTATIONS !== 'true'
                ? { grep: '^(?=.*@prod_safe(?![a-zA-Z0-9_]))(?!.*@mutating(?![a-zA-Z0-9_]))' }
                : {}),
        },
        beforeTest: async function (test) {
            if (env.TEST_ENV === 'prod' && process.env.ALLOW_PROD_MUTATIONS !== 'true') {
                const fullTitle = `${test.parent ?? ''} ${test.title ?? ''}`;
                if (/@mutating(?![a-zA-Z0-9_])/.test(fullTitle) || !/@prod_safe(?![a-zA-Z0-9_])/.test(fullTitle)) {
                    throw new Error(
                        `PROD SAFETY BLOCK: Refusing to execute "${fullTitle.trim()}" on TEST_ENV=prod without ALLOW_PROD_MUTATIONS=true.`
                    );
                }
            }

            await allure.addLabel('app', options.appName);
            await allure.addLabel('device', env.IOS_DEVICE_NAME);
            await allure.addLabel('osVersion', env.IOS_PLATFORM_VERSION);

            if (env.RECORD_VIDEO) {
                try {
                    await driver.startRecordingScreen({ forceRestart: true });
                } catch {
                    // Screen recording is best-effort on real devices
                }
            }
        },
        afterTest: async function (_test, _context, { passed }) {
            let videoBase64: string | null = null;
            if (env.RECORD_VIDEO) {
                try {
                    videoBase64 = await driver.stopRecordingScreen();
                } catch {
                    // Ignore if recording was not active
                }
            }

            if (!passed) {
                try {
                    const screenshot = await driver.takeScreenshot();
                    await allure.addAttachment('Failure Screenshot', Buffer.from(screenshot, 'base64'), 'image/png');
                } catch {
                    // Ignore screenshot failure
                }

                try {
                    const pageSource = await driver.getPageSource();
                    await allure.addAttachment('Page Source (XML)', pageSource, 'application/xml');
                } catch {
                    // Ignore page source failure
                }

                if (videoBase64) {
                    try {
                        await allure.addAttachment('Failure Video', Buffer.from(videoBase64, 'base64'), 'video/mp4');
                    } catch {
                        // Ignore video attachment failure
                    }
                }
            }
        },
    };
}
