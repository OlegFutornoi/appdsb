import fs from 'node:fs';
import path from 'node:path';
import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { ActiveOrdersPage } from '@tests/web/ds/crm/pages/ActiveOrdersPage.js';

export class CrmShiftQueuePage {
    readonly page: Page;
    readonly activeOrders: ActiveOrdersPage;
    readonly queueTab: Locator;
    readonly queueContainer: Locator;
    readonly shiftCards: Locator;
    readonly candidateNames: Locator;
    readonly approveButton: Locator;
    readonly refuseButton: Locator;

    constructor(page: Page, baseUrl: string) {
        this.page = page;
        this.activeOrders = new ActiveOrdersPage(page, baseUrl);
        this.queueTab = page.getByRole('tab', { name: 'Черга на зміну' });
        this.queueContainer = page.locator('.shift-queue');
        this.shiftCards = this.queueContainer.locator('button.shift-queue__shift');
        this.candidateNames = this.queueContainer.locator('.shift-queue__name');
        this.approveButton = this.queueContainer.getByRole('button', { name: 'Підтвердити' });
        this.refuseButton = this.queueContainer.getByRole('button', { name: 'Відмовити' });
    }

    startRuntimeGuard(): void {
        this.activeOrders.startRuntimeGuard();
    }

    stopRuntimeGuard(): void {
        this.activeOrders.stopRuntimeGuard();
    }

    assertZeroRuntimeErrors(): void {
        this.activeOrders.assertZeroRuntimeErrors();
    }

    async loginAs(email: string, password: string): Promise<void> {
        await this.activeOrders.loginAs(email, password);
    }

    async gotoOrdersList(): Promise<void> {
        await this.activeOrders.gotoActiveOrdersTabAndCapture();
    }

    async selectOrderByName(orderName: string, orderId: string): Promise<void> {
        await expect(this.activeOrders.searchInput).toBeVisible({ timeout: 10_000 });
        await this.activeOrders.searchInput.fill(orderName);
        const card = this.activeOrders.leftListPane.getByText(orderName, { exact: true }).first();
        await expect(card).toBeVisible({ timeout: 15_000 });

        const queueListPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes(`/v1/orders/order/${orderId}/shift-queue/`) &&
                !res.url().includes('/shift-queue//') &&
                res.request().method() === 'GET' &&
                res.status() === 200,
            { timeout: 15_000 }
        );
        await card.click();
        await queueListPromise;
        await expect(this.queueTab).toBeVisible({ timeout: 10_000 });
    }

    async assertQueueTabDisabled(): Promise<void> {
        await expect(this.queueTab).toBeVisible({ timeout: 10_000 });
        await expect(this.queueTab).toHaveAttribute('aria-disabled', 'true');
    }

    async openQueueTab(): Promise<void> {
        await expect(this.queueTab).toBeVisible({ timeout: 10_000 });
        await expect(this.queueTab).toHaveAttribute('aria-disabled', 'false');
        await this.queueTab.click();
        await expect(this.queueTab).toHaveAttribute('aria-selected', 'true');
        await expect(this.queueContainer).toBeVisible({ timeout: 10_000 });
    }

    async assertVisibleShiftCount(expectedCount: number): Promise<void> {
        await expect(this.shiftCards).toHaveCount(expectedCount, { timeout: 10_000 });
    }

    async selectShiftCard(orderId: string, shiftId: string, labelPattern: RegExp): Promise<void> {
        const card = this.shiftCards.filter({ hasText: labelPattern }).first();
        await expect(card).toBeVisible({ timeout: 10_000 });
        const detailPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes(`/v1/orders/order/${orderId}/shift-queue/${shiftId}/`) &&
                res.request().method() === 'GET' &&
                res.status() === 200,
            { timeout: 15_000 }
        );
        await card.click();
        await detailPromise;
        await expect(this.candidateNames.first()).toBeVisible({ timeout: 10_000 });
    }

    async assertConfirmedBadgeCount(expectedCount: number): Promise<void> {
        await expect(this.queueContainer.getByText('Підтверджено', { exact: true })).toHaveCount(expectedCount, {
            timeout: 10_000,
        });
    }

    async clickCandidateByIndex(index: number): Promise<void> {
        const nameEl = this.candidateNames.nth(index);
        await expect(nameEl).toBeVisible({ timeout: 10_000 });
        await nameEl.click();
    }

    async assertFullShiftGuard(): Promise<void> {
        await expect(this.approveButton).toBeVisible({ timeout: 10_000 });
        await expect(this.approveButton).toBeDisabled();
        await expect(this.refuseButton).toBeVisible({ timeout: 10_000 });
        await expect(this.refuseButton).toBeEnabled();
        await this.approveButton.locator('..').hover();
    }

    async assertOverlapIconOnCandidate(index: number): Promise<void> {
        const nameRow = this.candidateNames.nth(index).locator('..');
        const overlapIcon = nameRow.locator('svg').first();
        await expect(overlapIcon).toBeVisible({ timeout: 10_000 });
        await overlapIcon.hover();
    }

    async assertNoOverlapIconOnCandidate(index: number): Promise<void> {
        const nameRow = this.candidateNames.nth(index).locator('..');
        await expect(nameRow.locator('svg')).toHaveCount(0, { timeout: 10_000 });
    }

    async approveSelectedCandidate(contractorId: string): Promise<void> {
        await expect(this.approveButton).toBeVisible({ timeout: 10_000 });
        await expect(this.approveButton).toBeEnabled();
        const patchPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes(`/v1/orders/open-shift/${contractorId}/open/`) && res.request().method() === 'PATCH',
            { timeout: 15_000 }
        );
        await this.approveButton.click();
        const res = await patchPromise;
        expect(res.status(), 'PATCH assign from shift queue must return 200').toBe(200);
    }

    async refuseSelectedCandidate(contractorId: string): Promise<void> {
        await expect(this.refuseButton).toBeVisible({ timeout: 10_000 });
        await expect(this.refuseButton).toBeEnabled();
        const patchPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes(`/v1/orders/open-shift/${contractorId}/open/`) && res.request().method() === 'PATCH',
            { timeout: 15_000 }
        );
        await this.refuseButton.click();
        const res = await patchPromise;
        expect(res.status(), 'PATCH refuse from shift queue must return 200').toBe(200);
    }

    async finalizeDemoVideo(context: BrowserContext, videoDir: string, filename: string): Promise<void> {
        const video = this.page.video();
        await context.close();
        if (!video) return;
        const savedPath = await video.path();
        const targetPath = path.join(videoDir, filename);
        if (savedPath !== targetPath) {
            fs.renameSync(savedPath, targetPath);
        }
    }
}
