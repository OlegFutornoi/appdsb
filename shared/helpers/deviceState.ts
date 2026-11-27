import allure from '@wdio/allure-reporter';
import { driver } from '@wdio/globals';
import { relaunchApp } from './appLifecycle.js';

/**
 * Mobile device lifecycle, interruption, and network state helpers for real iOS testing.
 */
export async function sendToBackgroundAndResume(seconds = 3): Promise<void> {
    await allure.step(`Send app to background for ${seconds}s and resume`, async () => {
        await driver.background(seconds);
    });
}

export async function verifyRelaunch(bundleId: string): Promise<void> {
    await allure.step(`Cold relaunch ${bundleId} to verify persisted session/state`, async () => {
        await relaunchApp(bundleId);
    });
}

/**
 * Triggers a brief lock/unlock or orientation check when supported by the device.
 */
export async function getDeviceOrientation(): Promise<string> {
    return driver.getOrientation();
}
