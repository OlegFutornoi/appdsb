import allure from '@wdio/allure-reporter';
import { driver } from '@wdio/globals';
import { stopIosScreenRecording } from '../shared/helpers/iosScreenRecorder.js';
import { requireMobileEnv } from './env.js';

export interface AppConfigOptions {
    appName: 'DS' | 'DSB';
    bundleIdEnvKey: 'DS_BUNDLE_ID' | 'DSB_BUNDLE_ID';
    specs: string[];
    mochaTimeout?: number;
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
            timeout: options.mochaTimeout ?? 120000,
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

            if (env.RECORD_VIDEO && !process.env.SAVE_VIDEO_PATH && !process.env.SAVE_SUITE_VIDEO_PATH) {
                try {
                    await driver.startRecordingScreen({ forceRestart: true });
                } catch (err) {
                    console.warn(
                        '[video] startRecordingScreen skipped:',
                        err instanceof Error ? err.message : String(err)
                    );
                }
            }
        },
        afterTest: async function (_test, _context, { passed }) {
            let videoBase64: string | null = null;
            if (process.env.SAVE_SUITE_VIDEO_PATH) {
                // Continuous suite-level recording is managed by the spec's before()/after() hooks.
            } else if (process.env.SAVE_VIDEO_PATH) {
                try {
                    await stopIosScreenRecording();
                } catch (err) {
                    console.warn(
                        `[video] Failed to finalize recording for ${process.env.SAVE_VIDEO_PATH}:`,
                        err instanceof Error ? err.message : String(err)
                    );
                }
            } else if (env.RECORD_VIDEO) {
                try {
                    videoBase64 = await driver.stopRecordingScreen();
                } catch (err) {
                    console.warn(
                        '[video] stopRecordingScreen skipped:',
                        err instanceof Error ? err.message : String(err)
                    );
                }
            }

            if (!passed) {
                try {
                    const screenshot = await driver.takeScreenshot();
                    await allure.addAttachment('Failure Screenshot', Buffer.from(screenshot, 'base64'), 'image/png');
                } catch (err) {
                    console.warn(
                        '[allure] Failure screenshot skipped:',
                        err instanceof Error ? err.message : String(err)
                    );
                }

                try {
                    const pageSource = await driver.getPageSource();
                    await allure.addAttachment('Page Source (XML)', pageSource, 'application/xml');
                } catch (err) {
                    console.warn(
                        '[allure] Page source capture skipped:',
                        err instanceof Error ? err.message : String(err)
                    );
                }

                if (videoBase64) {
                    try {
                        await allure.addAttachment('Failure Video', Buffer.from(videoBase64, 'base64'), 'video/mp4');
                    } catch (err) {
                        console.warn(
                            '[allure] Failure video attachment skipped:',
                            err instanceof Error ? err.message : String(err)
                        );
                    }
                }
            }
        },
    };
}
