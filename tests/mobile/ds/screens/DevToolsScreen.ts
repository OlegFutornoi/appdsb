import allure from '@wdio/allure-reporter';
import { $, $$, driver } from '@wdio/globals';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';

/**
 * Page Object for the in-app Dev Tools floating debug sheet (`[<>]` button on DS Home/SERP).
 * Allows inspecting/enabling Flutter `dart:io` HTTP Proxy Settings (`host:port`) after fresh TestFlight installs.
 */
export class DevToolsScreen extends BaseScreen {
    private get devToolsTitleSelector(): string {
        return this.byAccessibilityId('Dev Tools');
    }

    private get proxySettingsRowSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND label CONTAINS "Proxy Settings"');
    }

    private get enableProxySwitchSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeSwitch" AND label CONTAINS "Enable Proxy"');
    }

    private get proxyHostFieldSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeTextField" AND label CONTAINS "Proxy Host"');
    }

    private get proxyPortFieldSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeTextField" AND label CONTAINS "Proxy Port"');
    }

    private get proxySettingsTitleSelector(): string {
        return this.byAccessibilityId('Proxy Settings');
    }

    private get applyButtonSelector(): string {
        return this.byAccessibilityId('Apply');
    }

    private get backdropDismissSelector(): string {
        return this.byPredicate('name == "Маскувальний фон" OR name == "Закрити"');
    }

    private async setFlutterTextField(selector: string, targetValue: string, fieldLabel: string): Promise<void> {
        await allure.step(`Set Flutter field "${fieldLabel}" to "${targetValue}"`, async () => {
            await this.tap(selector);
            const current = ((await (await $(selector)).getAttribute('value')) as string | null) ?? '';
            if (current === targetValue) {
                return;
            }
            try {
                await (await $(selector)).clearValue();
            } catch {
                // Flutter iOS TextField may reject or partially ignore clearValue()
            }
            const remaining = ((await (await $(selector)).getAttribute('value')) as string | null) ?? '';
            if (remaining.length > 0) {
                await (await $(selector)).addValue('\uE003'.repeat(remaining.length + 2));
            }
            await (await $(selector)).addValue(targetValue);
            const updated = ((await (await $(selector)).getAttribute('value')) as string | null) ?? '';
            if (updated !== targetValue) {
                throw new Error(`Failed setting "${fieldLabel}" to "${targetValue}", got "${updated}"`);
            }
        });
    }

    /**
     * Opens Dev Tools via the bottom-left floating orange button (`[<>]`).
     */
    async openDevToolsSheet(): Promise<void> {
        await allure.step('Open in-app Dev Tools sheet', async () => {
            if (await this.isDisplayed(this.devToolsTitleSelector, 1000)) {
                return;
            }
            const win = await driver.getWindowRect();
            const buttons = await $$(this.byPredicate('type == "XCUIElementTypeButton" AND visible == true'));
            for (const btn of buttons) {
                try {
                    const loc = await btn.getLocation();
                    const size = await btn.getSize();
                    const label = await btn.getAttribute('label');
                    if (
                        loc.x < 80 &&
                        loc.y > win.height - 220 &&
                        loc.y < win.height - 80 &&
                        size.width <= 60 &&
                        !label
                    ) {
                        await btn.click();
                        await this.waitForDisplayed(this.devToolsTitleSelector, 5000);
                        return;
                    }
                } catch {
                    // Ignore transient element reads
                }
            }
            throw new Error('Could not locate floating Dev Tools ([<>]) button on DS Home screen');
        });
    }

    async closeDevToolsSheet(): Promise<void> {
        if (await this.isDisplayed(this.backdropDismissSelector, 1500)) {
            await this.tap(this.backdropDismissSelector, 'Close Dev Tools sheet');
        }
    }

    /**
     * Ensures Flutter in-app Proxy Settings route HTTP traffic to `${host}:${port}`.
     * Returns `true` if settings were modified (caller should cold-relaunch to apply cleanly).
     */
    async ensureProxyConfigured(host: string, port: number): Promise<boolean> {
        return allure.step(`Ensure Dev Tools Proxy Settings target ${host}:${port}`, async () => {
            await this.openDevToolsSheet();
            await this.waitForDisplayed(this.proxySettingsRowSelector, 5000);
            const rowLabel = await this.getText(this.proxySettingsRowSelector, 5000);
            const expectedEndpoint = `${host}:${port}`;

            if (rowLabel.includes(expectedEndpoint) && !rowLabel.includes('Direct connection')) {
                await this.closeDevToolsSheet();
                return false;
            }

            await this.tap(this.proxySettingsRowSelector, 'Open Dev Tools "Proxy Settings"');
            await this.waitForDisplayed(this.enableProxySwitchSelector, 5000);

            const switchEl = await $(this.enableProxySwitchSelector);
            const switchValue = await switchEl.getAttribute('value');
            if (switchValue === '0') {
                await switchEl.click();
                await this.waitForDisplayed(this.proxyHostFieldSelector, 5000);
            }

            await this.setFlutterTextField(this.proxyHostFieldSelector, host, 'Proxy Host');
            await this.setFlutterTextField(this.proxyPortFieldSelector, String(port), 'Proxy Port');

            await this.tap(this.applyButtonSelector, `Apply Proxy ${expectedEndpoint}`);

            // On fresh iOS installs, first Apply triggers iOS Local Network permission alert ("Дозволити")
            // while the initial TCP reachability probe fails — accept the alert and tap Apply once more.
            const localNetAlertHandled = await this.acceptLocalNetworkAlertIfPresent();
            if (localNetAlertHandled || (await this.isDisplayed(this.proxySettingsTitleSelector, 2000))) {
                if (await this.isDisplayed(this.applyButtonSelector, 2000)) {
                    await this.tap(
                        this.applyButtonSelector,
                        `Retry Apply Proxy ${expectedEndpoint} after Local Network grant`
                    );
                }
            }

            await this.waitForNotDisplayed(this.proxySettingsTitleSelector, 8000);
            await this.closeDevToolsSheet();
            return true;
        });
    }

    /**
     * Disables Flutter in-app HTTP Proxy so subsequent tests under `appium:noReset: true`
     * do not route traffic to a dead Proxyman port.
     */
    async disableProxy(): Promise<void> {
        await allure.step('Disable Dev Tools HTTP Proxy (teardown)', async () => {
            await this.openDevToolsSheet();
            await this.waitForDisplayed(this.proxySettingsRowSelector, 5000);
            const rowLabel = await this.getText(this.proxySettingsRowSelector, 5000);
            if (rowLabel.includes('Direct connection') || rowLabel.includes('Disabled')) {
                await this.closeDevToolsSheet();
                return;
            }
            await this.tap(this.proxySettingsRowSelector, 'Open Dev Tools "Proxy Settings"');
            await this.waitForDisplayed(this.enableProxySwitchSelector, 5000);
            const switchEl = await $(this.enableProxySwitchSelector);
            const switchValue = await switchEl.getAttribute('value');
            if (switchValue === '1') {
                await switchEl.click();
            }
            await this.tap(this.applyButtonSelector, 'Apply Direct connection (disable proxy)');
            await this.waitForNotDisplayed(this.proxySettingsTitleSelector, 8000);
            await this.closeDevToolsSheet();
        });
    }

    private async acceptLocalNetworkAlertIfPresent(): Promise<boolean> {
        try {
            await driver.waitUntil(
                async () => {
                    try {
                        const text = await driver.getAlertText();
                        return Boolean(text);
                    } catch {
                        return false;
                    }
                },
                { timeout: 3500, interval: 500 }
            );
        } catch {
            return false;
        }

        await allure.step('Accept iOS Local Network permission alert for Dev Tools Proxy', async () => {
            try {
                const rawButtons: unknown = await driver.execute('mobile: alert', { action: 'getButtons' });
                const buttons = Array.isArray(rawButtons)
                    ? rawButtons.filter((b): b is string => typeof b === 'string')
                    : [];
                const allowBtn = ['Дозволити', 'Allow'].find((lbl) => buttons.includes(lbl));
                if (allowBtn) {
                    await driver.execute('mobile: alert', { action: 'accept', buttonLabel: allowBtn });
                } else {
                    await driver.acceptAlert();
                }
            } catch {
                await driver.acceptAlert().catch(() => undefined);
            }
        });
        return true;
    }
}
