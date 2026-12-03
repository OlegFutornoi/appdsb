import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { driver } from '@wdio/globals';
import { getEnv } from '@config/env.js';

/**
 * Resolves a single-source-of-truth video output path inside `<VIDEO_DIR>/<issueId>/`
 * with sequential versioning (`<prefix>-V1.mp4`, `<prefix>-V2.mp4`, ...),
 * overridable via `VIDEO_DIR` or `SAVE_SUITE_VIDEO_PATH`.
 */
export function resolveTaskVideoPath(issueId: string, filenamePrefix: string): string {
    if (process.env.SAVE_SUITE_VIDEO_PATH) {
        return process.env.SAVE_SUITE_VIDEO_PATH;
    }
    const videoDir = getEnv().VIDEO_DIR;
    const cleanIssue = issueId.replace(/[^a-zA-Z0-9_-]/g, '');
    const issueDir = path.join(videoDir, cleanIssue);

    let maxVersion = 0;
    if (fs.existsSync(issueDir)) {
        const escapedPrefix = filenamePrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const versionPattern = new RegExp(`^${escapedPrefix}-V(\\d+)\\.mp4$`);
        for (const entry of fs.readdirSync(issueDir)) {
            const match = versionPattern.exec(entry);
            if (match) {
                const ver = Number.parseInt(match[1], 10);
                if (Number.isFinite(ver) && ver > maxVersion) {
                    maxVersion = ver;
                }
            }
        }
    }

    return path.join(issueDir, `${filenamePrefix}-V${maxVersion + 1}.mp4`);
}

interface CapturedFrame {
    filePath: string;
    timestampMs: number;
}

interface ActiveRecording {
    abortController: AbortController;
    loopPromise: Promise<void>;
    tempDir: string;
    finalMp4Path: string;
    frames: CapturedFrame[];
}

let activeRecording: ActiveRecording | null = null;

const JPEG_SOI = Buffer.from([0xff, 0xd8]);
const JPEG_EOI = Buffer.from([0xff, 0xd9]);
const MJPEG_READ_TIMEOUT_MS = 1500;

async function readChunkWithTimeout(
    reader: ReadableStreamDefaultReader<Uint8Array>,
    timeoutMs: number
): Promise<{ value?: Uint8Array; done: boolean; timedOut: boolean }> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        const result = await Promise.race([
            reader.read().then((r) => ({ ...r, timedOut: false })),
            new Promise<{ done: boolean; timedOut: boolean }>((resolve) => {
                timer = setTimeout(() => resolve({ done: false, timedOut: true }), timeoutMs);
            }),
        ]);
        return result;
    } finally {
        if (timer) {
            clearTimeout(timer);
        }
    }
}

async function pumpMjpegStream(
    url: string,
    tempDir: string,
    frames: CapturedFrame[],
    signal: AbortSignal
): Promise<void> {
    let frameIndex = 0;
    while (!signal.aborted) {
        const attemptAc = new AbortController();
        const onOuterAbort = (): void => attemptAc.abort();
        signal.addEventListener('abort', onOuterAbort, { once: true });

        try {
            const connectTimer = setTimeout(() => attemptAc.abort(), 3000);
            let res: Response;
            try {
                res = await fetch(url, { signal: attemptAc.signal });
            } finally {
                clearTimeout(connectTimer);
            }
            if (!res.ok || !res.body) {
                await new Promise((r) => setTimeout(r, 400));
                continue;
            }
            const reader = res.body.getReader();
            let buf: Buffer = Buffer.alloc(0);

            while (!signal.aborted) {
                const { value, done, timedOut } = await readChunkWithTimeout(reader, MJPEG_READ_TIMEOUT_MS);
                if (timedOut) {
                    // WDA MJPEG server can silently stall after keyboard/relaunch — force clean reconnect
                    attemptAc.abort();
                    await reader.cancel().catch(() => undefined);
                    break;
                }
                if (done || !value) {
                    break;
                }
                buf = Buffer.concat([buf, Buffer.from(value)]);

                let soiIdx = buf.indexOf(JPEG_SOI);
                while (soiIdx !== -1) {
                    const eoiIdx = buf.indexOf(JPEG_EOI, soiIdx + 2);
                    if (eoiIdx === -1) {
                        if (soiIdx > 0) {
                            buf = buf.subarray(soiIdx);
                        }
                        break;
                    }
                    const jpeg = buf.subarray(soiIdx, eoiIdx + 2);
                    buf = buf.subarray(eoiIdx + 2);

                    frameIndex += 1;
                    const filePath = path.join(tempDir, `frame_${String(frameIndex).padStart(6, '0')}.jpg`);
                    fs.writeFileSync(filePath, jpeg);
                    frames.push({ filePath, timestampMs: Date.now() });

                    soiIdx = buf.indexOf(JPEG_SOI);
                }

                if (buf.length > 8 * 1024 * 1024) {
                    buf = Buffer.alloc(0);
                }
            }
        } catch {
            if (signal.aborted) {
                break;
            }
            await new Promise((r) => setTimeout(r, 300));
        } finally {
            signal.removeEventListener('abort', onOuterAbort);
        }
    }
}

/**
 * Starts a 1:1 real-time iPhone screen recording directly from WDA's MJPEG stream (`127.0.0.1:9100`)
 * with an automatic 1.5s stall watchdog so keyboard/relaunch transitions never freeze the stream.
 */
export async function startIosScreenRecording(outputMp4Path: string, mjpegPort = 9100): Promise<void> {
    if (activeRecording) {
        await stopIosScreenRecording();
    }

    const finalMp4Path = path.resolve(process.cwd(), outputMp4Path);
    fs.mkdirSync(path.dirname(finalMp4Path), { recursive: true });
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'appds-ios-rec-'));

    try {
        await driver.updateSettings({
            mjpegServerScreenshotQuality: 75,
            mjpegServerFramerate: 15,
        });
    } catch (err) {
        console.warn('[video] WDA MJPEG quality tuning skipped:', err instanceof Error ? err.message : String(err));
    }

    const abortController = new AbortController();
    const frames: CapturedFrame[] = [];
    const loopPromise = pumpMjpegStream(`http://127.0.0.1:${mjpegPort}`, tempDir, frames, abortController.signal);

    activeRecording = {
        abortController,
        loopPromise,
        tempDir,
        finalMp4Path,
        frames,
    };
}

/**
 * Stops the WDA MJPEG capture and builds a 1:1 real-time H.264 QuickTime-native MP4.
 */
export async function stopIosScreenRecording(): Promise<string | null> {
    const rec = activeRecording;
    activeRecording = null;
    if (!rec) {
        return null;
    }

    const stoppedAtMs = Date.now();
    rec.abortController.abort();
    await rec.loopPromise.catch(() => undefined);

    try {
        if (rec.frames.length === 0) {
            console.warn('[video] Zero frames captured from WDA MJPEG stream.');
            return null;
        }

        const lines: string[] = [];
        for (let i = 0; i < rec.frames.length; i++) {
            const cur = rec.frames[i];
            const nextTs = i + 1 < rec.frames.length ? rec.frames[i + 1].timestampMs : stoppedAtMs;
            const durationSec = Math.max(0.04, Math.min(30, (nextTs - cur.timestampMs) / 1000));
            lines.push(`file '${cur.filePath.replace(/'/g, "'\\''")}'`);
            lines.push(`duration ${durationSec.toFixed(3)}`);
        }
        const last = rec.frames[rec.frames.length - 1];
        lines.push(`file '${last.filePath.replace(/'/g, "'\\''")}'`);

        const concatPath = path.join(rec.tempDir, 'frames.txt');
        fs.writeFileSync(concatPath, `${lines.join('\n')}\n`, 'utf8');

        execFileSync(
            'ffmpeg',
            [
                '-y',
                '-f',
                'concat',
                '-safe',
                '0',
                '-i',
                concatPath,
                '-vf',
                'scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p',
                '-r',
                '25',
                '-c:v',
                'libx264',
                '-preset',
                'fast',
                '-crf',
                '23',
                '-movflags',
                '+faststart',
                '-an',
                rec.finalMp4Path,
            ],
            { stdio: 'pipe', timeout: 120_000 }
        );

        const totalSec = ((stoppedAtMs - rec.frames[0].timestampMs) / 1000).toFixed(1);
        const lastFrameGapSec = ((stoppedAtMs - last.timestampMs) / 1000).toFixed(1);
        console.warn(
            `[video] Saved 1:1 QuickTime iPhone recording (${rec.frames.length} frames, ~${totalSec}s, lastGap=${lastFrameGapSec}s) -> ${rec.finalMp4Path}`
        );
        return rec.finalMp4Path;
    } finally {
        fs.rmSync(rec.tempDir, { recursive: true, force: true });
    }
}
