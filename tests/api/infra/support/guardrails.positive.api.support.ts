export const REPO_ROOT = process.cwd();

export function restoreEnvVar(key: string, previous: string | undefined): void {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
}
