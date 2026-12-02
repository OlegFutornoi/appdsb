import { driver } from '@wdio/globals';

/**
 * Helpers for managing TestFlight apps on real iOS devices (where noReset: true).
 */
export async function activateApp(bundleId: string): Promise<void> {
    await driver.execute('mobile: activateApp', { bundleId });
}

export async function terminateApp(bundleId: string): Promise<void> {
    await driver.execute('mobile: terminateApp', { bundleId });
}

export async function relaunchApp(bundleId: string): Promise<void> {
    await terminateApp(bundleId);
    await activateApp(bundleId);
}

/**
 * iOS app states: 0 = not installed, 1 = not running, 2 = background suspended, 3 = background, 4 = foreground
 */
export async function getAppState(bundleId: string): Promise<number> {
    const state = (await driver.execute('mobile: queryAppState', { bundleId })) as unknown;
    return Number(state);
}

/**
 * Opens a universal link / OneLink / custom URL scheme on iOS via XCUITest `mobile: deepLink`.
 */
export async function openDeepLink(url: string, bundleId?: string): Promise<void> {
    const args: { url: string; bundleId?: string } = { url };
    if (bundleId) {
        args.bundleId = bundleId;
    }
    await driver.execute('mobile: deepLink', args);
}
