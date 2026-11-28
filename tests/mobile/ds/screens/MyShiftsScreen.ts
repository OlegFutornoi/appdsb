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
}
