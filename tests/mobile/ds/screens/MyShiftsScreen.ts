import allure from '@wdio/allure-reporter';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';

export class MyShiftsScreen extends BaseScreen {
    private get plannedHeaderSelector(): string {
        return this.byAccessibilityId('Заплановані');
    }

    async waitForLoaded(timeout = 15000): Promise<void> {
        await allure.step('Wait for "Завдання" (My Shifts) screen to load', async () => {
            await this.waitForDisplayed(this.plannedHeaderSelector, timeout);
        });
    }

    async hasShiftCardDisplayed(titleFragment: string): Promise<boolean> {
        const escaped = this.escapePredicate(titleFragment);
        const selector = this.byPredicate(`label CONTAINS "${escaped}" OR name CONTAINS "${escaped}"`);
        return this.isDisplayed(selector, 8000);
    }

    async openShiftCard(titleFragment: string, maxScrolls = 4): Promise<boolean> {
        const escaped = this.escapePredicate(titleFragment);
        const selector = this.byPredicate(`label CONTAINS "${escaped}" OR name CONTAINS "${escaped}"`);
        return allure.step(`Open shift card "${titleFragment}" in "Завдання"`, async () => {
            for (let attempt = 0; attempt <= maxScrolls; attempt++) {
                if (await this.isDisplayed(selector, 3000)) {
                    await this.tap(selector, `Tap shift card "${titleFragment}"`);
                    return true;
                }
                if (attempt < maxScrolls) {
                    await this.swipe('up');
                }
            }
            return false;
        });
    }
}
