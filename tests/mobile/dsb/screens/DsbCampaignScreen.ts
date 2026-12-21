import assert from 'node:assert/strict';
import allure from '@wdio/allure-reporter';
import { $$, driver } from '@wdio/globals';
import type { BadgeOrder } from '@shared/helpers/dsbBadgeSetup.js';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';
import { DsbHomeScreen } from '@dsb/screens/DsbHomeScreen.js';
import { DsbLoginScreen } from '@dsb/screens/DsbLoginScreen.js';
import { DsbTasksScreen } from '@dsb/screens/DsbTasksScreen.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { requireMobileEnv } from '@config/env.js';

export class DsbCampaignScreen extends BaseScreen {
    private readonly home = new DsbHomeScreen();
    private readonly login = new DsbLoginScreen();
    private readonly tasks = new DsbTasksScreen();

    private exactText(text: string): string {
        const value = this.escapePredicate(text);
        return this.byPredicate(`type == "XCUIElementTypeStaticText" AND (name == "${value}" OR label == "${value}")`);
    }

    async authenticate(phone: string, otp: string, tenant: string): Promise<void> {
        const ready = async () => {
            if (await this.isDisplayed('~Оберіть компанію', 450)) {
                const name = this.escapePredicate(tenant);
                await this.tap(this.byPredicate(`type == "XCUIElementTypeStaticText" AND label ENDSWITH "${name}"`));
                await this.tap('~Увійти');
            }
            return this.home.isAuthenticated(2500);
        };
        await this.login.ensureLoggedIn(phone, otp, ready);
    }

    async refresh(): Promise<void> {
        const { DSB_BUNDLE_ID } = requireMobileEnv();
        assert.ok(DSB_BUNDLE_ID, 'Missing DSB bundle ID');
        await relaunchApp(DSB_BUNDLE_ID);
        await this.home.waitForLoaded();
    }

    async openFeed(category: string): Promise<void> {
        await this.home.openSearchTab();
        const categoryOption = this.exactText(category);
        const categoryFilter = this.byPredicate(
            'type == "XCUIElementTypeImage" AND (name CONTAINS "Ким хочеш працювати" OR label CONTAINS "Ким хочеш працювати")'
        );
        const choice = this.escapePredicate(category);
        const selected = this.byPredicate(`name == "${choice}" OR label == "${choice}"`);
        if (await this.isDisplayed(categoryFilter, 750)) {
            await this.tap(categoryFilter);
            await this.tap(categoryOption);
        } else {
            await this.waitForDisplayed(selected, 8000);
        }
    }

    async openInvites(): Promise<void> {
        await this.home.openTasksTab();
        await this.tasks.selectOffersSegment();
    }

    private cardSelector(target: BadgeOrder): string {
        const date = new Intl.DateTimeFormat('uk-UA', {
            day: 'numeric',
            month: 'long',
            timeZone: 'Europe/Kyiv',
        }).format(new Date(`${target.date}T10:00:00Z`));
        const tokens = [target.category, target.location, 'Початок:', date].map((value) => this.escapePredicate(value));
        return this.byPredicate(
            '(type == "XCUIElementTypeImage" OR type == "XCUIElementTypeOther") AND ' +
                tokens.map((value) => `name CONTAINS "${value}"`).join(' AND ')
        );
    }

    async cardLabel(target: BadgeOrder): Promise<string> {
        const label = await (await this.findCard(target)).getAttribute('name');
        assert.ok(label, 'Order card has no accessibility label');
        return label;
    }

    private async findCard(target: BadgeOrder) {
        const selector = this.cardSelector(target);
        for (let tries = 0; tries < 8; tries++) {
            const visible = [];
            for (const card of await $$(selector)) {
                if (await card.isDisplayed()) visible.push(card);
            }
            if (visible.length === 1) return visible[0];
            assert.ok(visible.length < 2, 'Multiple cards matched the exact location, category and shift date');
            await driver.execute('mobile: swipe', { direction: tries === 0 ? 'down' : 'up' });
        }
        throw new Error(`Order ${target.id} did not appear in the current list`);
    }

    async openDetails(target: BadgeOrder): Promise<void> {
        await (await this.findCard(target)).click();
        await this.waitForDisplayed('~Відгукнутись', 12000);
    }

    async assertDetailBadge(badge: string): Promise<void> {
        await this.waitForDisplayed(this.exactText(badge), 10000);
    }

    async assertNoDetailBadge(badge: string): Promise<void> {
        await this.waitForDisplayed('~Відгукнутись', 12000);
        assert.equal(await this.isDisplayed(this.exactText(badge), 1200), false);
    }

    async capture(label: string): Promise<void> {
        await allure.addAttachment(label, Buffer.from(await driver.takeScreenshot(), 'base64'), 'image/png');
    }
}
