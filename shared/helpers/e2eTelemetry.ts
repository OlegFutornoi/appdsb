import type { HrShiftStatusResponse } from '@shared/api/common/schemas/shift.schema.js';

export interface TelemetryStep {
    step: string;
    timestamp: string;
    durationMs: number;
    status?: string;
    notes?: Record<string, unknown>;
}

export interface TelemetryAnomaly {
    severity: 'info' | 'warning' | 'bug';
    code: string;
    message: string;
    evidence?: unknown;
}

export interface E2eTelemetryReport {
    testId: string;
    env: string;
    startedAt: string;
    finishedAt: string;
    totalDurationMs: number;
    entities: Record<string, unknown>;
    stepLogs: string[];
    steps: TelemetryStep[];
    anomalies: TelemetryAnomaly[];
}

/**
 * Collects step timings, state transitions, and data-integrity anomalies
 * during cross-system shift lifecycle tests to surface subtle backend/UI bugs.
 */
export class E2eTelemetry {
    private readonly testId: string;
    private readonly env: string;
    private readonly startedAtMs: number;
    private readonly entities: Record<string, unknown> = {};
    private readonly steps: TelemetryStep[] = [];
    private readonly anomalies: TelemetryAnomaly[] = [];
    private readonly stepLogs: string[] = [];

    constructor(testId: string, env: string) {
        this.testId = testId;
        this.env = env;
        this.startedAtMs = Date.now();
    }

    /**
     * Writes a concise, factual, numbered step line to stdout and stores it in the telemetry report.
     * Example: [1] Contractor created: id=... | categories=[...]
     */
    logStep(stepNo: number | string, message: string): void {
        const elapsedSec = ((Date.now() - this.startedAtMs) / 1000).toFixed(1);
        const line = `[${this.testId}][+${elapsedSec}s][${stepNo}] ${message}`;
        this.stepLogs.push(line);
        process.stdout.write(`${line}\n`);
    }

    /**
     * Logs a concise, factual failure reason for the exact failing step and throws an Error.
     */
    logFail(stepNo: number | string, reason: string): never {
        const elapsedSec = ((Date.now() - this.startedAtMs) / 1000).toFixed(1);
        const line = `[${this.testId}][+${elapsedSec}s][FAIL][${stepNo}] ${reason}`;
        this.stepLogs.push(line);
        process.stdout.write(`${line}\n`);
        throw new Error(line);
    }

    setEntity(key: string, value: unknown): void {
        this.entities[key] = value;
    }

    async measure<T>(
        step: string,
        fn: () => Promise<T>,
        extractMeta?: (result: T) => { status?: string; notes?: Record<string, unknown> }
    ): Promise<T> {
        const start = Date.now();
        try {
            const result = await fn();
            const durationMs = Date.now() - start;
            const meta = extractMeta ? extractMeta(result) : undefined;
            this.steps.push({
                step,
                timestamp: new Date().toISOString(),
                durationMs,
                status: meta?.status,
                notes: meta?.notes,
            });
            return result;
        } catch (error) {
            const durationMs = Date.now() - start;
            this.steps.push({
                step,
                timestamp: new Date().toISOString(),
                durationMs,
                status: 'ERROR',
                notes: { error: error instanceof Error ? error.message : String(error) },
            });
            throw error;
        }
    }

    recordAnomaly(severity: TelemetryAnomaly['severity'], code: string, message: string, evidence?: unknown): void {
        this.anomalies.push({ severity, code, message, evidence });
    }

    /**
     * Audits final HR shift payload for timing, timezone, billing, and formatting weak spots.
     */
    auditFinalShift(detail: HrShiftStatusResponse, expectedHoldSeconds: number): void {
        if (detail.contractor_date_start && detail.contractor_date_end) {
            const startMs = Date.parse(detail.contractor_date_start);
            const endMs = Date.parse(detail.contractor_date_end);
            if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
                this.recordAnomaly('bug', 'INVALID_SHIFT_TIMESTAMPS', 'Unparseable contractor_date_start/end', {
                    contractor_date_start: detail.contractor_date_start,
                    contractor_date_end: detail.contractor_date_end,
                });
            } else {
                const actualSec = (endMs - startMs) / 1000;
                if (actualSec <= 0) {
                    this.recordAnomaly('bug', 'NON_POSITIVE_DURATION', `Shift end <= start (${actualSec}s)`, {
                        contractor_date_start: detail.contractor_date_start,
                        contractor_date_end: detail.contractor_date_end,
                    });
                } else if (actualSec < expectedHoldSeconds - 2) {
                    this.recordAnomaly(
                        'warning',
                        'SHORT_RECORDED_DURATION',
                        `Backend recorded ${actualSec.toFixed(1)}s vs expected >=${expectedHoldSeconds}s`
                    );
                }
            }
        } else {
            this.recordAnomaly('bug', 'MISSING_CONTRACTOR_TIMESTAMPS', 'Missing contractor_date_start or end', detail);
        }

        const rawToPay = detail.to_pay;
        const isMissingToPay = rawToPay === null || rawToPay === undefined || String(rawToPay).trim() === '';
        const numericToPay = isMissingToPay ? Number.NaN : Number(rawToPay);
        if (isMissingToPay || Number.isNaN(numericToPay) || numericToPay < 0) {
            this.recordAnomaly('bug', 'INVALID_TO_PAY', `Invalid to_pay value: ${String(detail.to_pay)}`);
        }
        if (expectedHoldSeconds < 180 && numericToPay === 0) {
            this.recordAnomaly(
                'info',
                'SHORT_SHIFT_ZERO_PAY',
                `Short shift (${expectedHoldSeconds}s) rounded to work_time=${String(detail.work_time)}, to_pay=${String(detail.to_pay)}`
            );
        }

        if (detail.is_overdue === true || detail.is_overdue === 'true') {
            this.recordAnomaly('warning', 'UNEXPECTED_OVERDUE', 'Fresh shift was unexpectedly flagged is_overdue=true');
        }

        if (detail.full_name && /\s{2,}/.test(detail.full_name)) {
            this.recordAnomaly(
                'warning',
                'DOUBLE_SPACE_FULL_NAME',
                `Double whitespace detected in full_name: "${detail.full_name}"`
            );
        }
    }

    buildReport(): E2eTelemetryReport {
        return {
            testId: this.testId,
            env: this.env,
            startedAt: new Date(this.startedAtMs).toISOString(),
            finishedAt: new Date().toISOString(),
            totalDurationMs: Date.now() - this.startedAtMs,
            entities: this.entities,
            stepLogs: this.stepLogs,
            steps: this.steps,
            anomalies: this.anomalies,
        };
    }
}
