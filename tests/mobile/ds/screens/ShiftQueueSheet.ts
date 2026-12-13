import allure from '@wdio/allure-reporter';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';

/**
 * DS iOS Shift Queue bottom sheet (#23610).
 *
 * Covers both Figma variants:
 * - Single full shift (`Немає вільних`, node `24265:281944`):
 *   "Ви будете у черзі на цю зміну №{N}" + shift chip + info text + "Чекати в черзі" + "Обрати інший час"
 * - Mixed full + free shifts (`Є і ті і ті`, node `24821:284609` / `24821:284738`):
 *   "Ви у черзі на наступні зміни:" + queued chips + "Решта змін чекають на підтвердження" + free chips + both CTAs
 */
export class ShiftQueueSheet extends BaseScreen {
    private get waitInQueueButtonSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND label CONTAINS "Чекати в черзі"');
    }

    private get chooseAnotherTimeButtonSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND label CONTAINS "Обрати інший час"');
    }

    private get infoBodySelector(): string {
        return this.byPredicate('label CONTAINS "Якщо черга звільниться" OR name CONTAINS "Якщо черга звільниться"');
    }

    private get mixedTitleSelector(): string {
        return this.byPredicate(
            'label CONTAINS "Ви у черзі на наступні зміни" OR name CONTAINS "Ви у черзі на наступні зміни"'
        );
    }

    private get remainingShiftsHeaderSelector(): string {
        return this.byPredicate('label CONTAINS "Решта змін чекають" OR name CONTAINS "Решта змін чекають"');
    }

    private singleTitleSelector(expectedQueueNumber: number): string {
        const expectedText = `Ви будете у черзі на цю зміну №${expectedQueueNumber}`;
        const escaped = this.escapePredicate(expectedText);
        return this.byPredicate(`label CONTAINS "${escaped}" OR name CONTAINS "${escaped}"`);
    }

    async isVisible(timeout = 3000): Promise<boolean> {
        return this.isDisplayed(this.waitInQueueButtonSelector, timeout);
    }

    async waitForSingleQueueSheet(expectedQueueNumber: number, timeout = 12_000): Promise<void> {
        await allure.step(`Wait for single-shift queue sheet (№${expectedQueueNumber})`, async () => {
            await this.waitForDisplayed(this.waitInQueueButtonSelector, timeout);
            await this.waitForDisplayed(this.singleTitleSelector(expectedQueueNumber), 5000);
            await this.waitForDisplayed(this.chooseAnotherTimeButtonSelector, 5000);
        });
    }

    async waitForMixedQueueSheet(timeout = 12_000): Promise<void> {
        await allure.step('Wait for mixed full+free shift queue sheet', async () => {
            await this.waitForDisplayed(this.waitInQueueButtonSelector, timeout);
            await this.waitForDisplayed(this.mixedTitleSelector, 5000);
            await this.waitForDisplayed(this.remainingShiftsHeaderSelector, 5000);
            await this.waitForDisplayed(this.chooseAnotherTimeButtonSelector, 5000);
        });
    }

    async isInfoBodyDisplayed(timeout = 4000): Promise<boolean> {
        return this.isDisplayed(this.infoBodySelector, timeout);
    }

    async hasShiftChipMatching(startTimeFragment: string, timeout = 4000): Promise<boolean> {
        const unpadded = startTimeFragment.replace(/^0/, '');
        const escA = this.escapePredicate(startTimeFragment);
        const escB = this.escapePredicate(unpadded);
        const predicate =
            escA === escB
                ? `label CONTAINS "${escA}" OR name CONTAINS "${escA}"`
                : `label CONTAINS "${escA}" OR name CONTAINS "${escA}" OR label CONTAINS "${escB}" OR name CONTAINS "${escB}"`;
        return this.isDisplayed(this.byPredicate(predicate), timeout);
    }

    async tapWaitInQueue(): Promise<void> {
        await this.tap(this.waitInQueueButtonSelector, 'Tap "Чекати в черзі" on queue sheet');
    }

    async tapChooseAnotherTime(): Promise<void> {
        await this.tap(this.chooseAnotherTimeButtonSelector, 'Tap "Обрати інший час" on queue sheet');
    }

    async waitForDismissed(timeout = 10_000): Promise<void> {
        await this.waitForNotDisplayed(this.waitInQueueButtonSelector, timeout);
    }
}
