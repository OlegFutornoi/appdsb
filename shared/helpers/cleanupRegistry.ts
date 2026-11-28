export interface CleanupTask {
    label: string;
    run: () => Promise<void>;
}

/**
 * Tracks test data created via Admin API and guarantees LIFO cleanup in afterEach,
 * even when assertions fail mid-test.
 */
export class CleanupRegistry {
    private readonly tasks: CleanupTask[] = [];

    register(label: string, run: () => Promise<void>): void {
        this.tasks.push({ label, run });
    }

    registerIf(condition: boolean, label: string, run: () => Promise<void>): void {
        if (condition) {
            this.tasks.push({ label, run });
        }
    }

    clear(): void {
        this.tasks.length = 0;
    }

    async runAll(): Promise<void> {
        const errors: string[] = [];

        while (this.tasks.length > 0) {
            const task = this.tasks.pop();
            if (!task) continue;
            try {
                await task.run();
            } catch (error) {
                const msg = error instanceof Error ? error.message : String(error);
                errors.push(`[${task.label}] ${msg}`);
            }
        }

        if (errors.length > 0) {
            console.warn(`Cleanup completed with warnings:\n${errors.join('\n')}`);
        }
    }
}
