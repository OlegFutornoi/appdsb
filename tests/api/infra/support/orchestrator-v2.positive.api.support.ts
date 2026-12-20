export const REPO_ROOT = process.cwd();

export interface AffectedSelectionJson {
    env: string;
    repeatEach: number;
    commands: Array<{ group: string; specs: string[]; cmd: string }>;
    skipped: Array<{ group: string; specs: string[]; reason: string }>;
}

export interface OrchestratorMetricsJson {
    totalRuns: number;
    passedCount: number;
    passRatePct: number;
    passAt1Count: number;
    passAt1RatePct: number;
    circuitBreakerCount: number;
    topBlockers: Array<{ reason: string; count: number }>;
}

export interface GcHygieneJson {
    errorCount: number;
    warnCount: number;
    status: string;
    findings: Array<{ severity: string; category: string; target: string }>;
}
