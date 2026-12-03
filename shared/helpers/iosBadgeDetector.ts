import zlib from 'node:zlib';
import { driver } from '@wdio/globals';

export interface ScreenRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface DecodedPng {
    width: number;
    height: number;
    rgba: Uint8Array;
}

export interface OrangeBadgeSample {
    orangePixels: number;
    totalPixels: number;
    detected: boolean;
    framesSampled: number;
}

export interface OrangeBadgeCheckOptions {
    minOrangePixels?: number;
    sampleCount?: number;
    sampleIntervalMs?: number;
    expectPresent?: boolean;
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function paethPredictor(a: number, b: number, c: number): number {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
}

/**
 * Zero-dependency 8-bit PNG decoder using Node built-in `zlib.inflateSync`.
 * Supports standard non-interlaced iOS screenshot PNGs (RGB, RGBA, Grayscale, Grayscale+Alpha).
 */
export function decodePngRgba(pngBuffer: Buffer): DecodedPng {
    if (pngBuffer.length < 33 || !pngBuffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
        throw new Error('Invalid PNG buffer: missing PNG signature');
    }

    let width = 0;
    let height = 0;
    let bitDepth = 0;
    let colorType = 0;
    let interlace = 0;
    const idatChunks: Buffer[] = [];

    let offset = 8;
    while (offset + 8 <= pngBuffer.length) {
        const length = pngBuffer.readUInt32BE(offset);
        const type = pngBuffer.toString('ascii', offset + 4, offset + 8);
        const dataStart = offset + 8;
        const dataEnd = dataStart + length;
        if (dataEnd + 4 > pngBuffer.length) {
            break;
        }

        if (type === 'IHDR') {
            width = pngBuffer.readUInt32BE(dataStart);
            height = pngBuffer.readUInt32BE(dataStart + 4);
            bitDepth = pngBuffer[dataStart + 8];
            colorType = pngBuffer[dataStart + 9];
            interlace = pngBuffer[dataStart + 12];
        } else if (type === 'IDAT') {
            idatChunks.push(pngBuffer.subarray(dataStart, dataEnd));
        } else if (type === 'IEND') {
            break;
        }

        offset = dataEnd + 4;
    }

    if (width <= 0 || height <= 0) {
        throw new Error('Invalid PNG buffer: missing IHDR dimensions');
    }
    if (bitDepth !== 8 || interlace !== 0) {
        throw new Error(`Unsupported PNG format (bitDepth=${bitDepth}, interlace=${interlace})`);
    }

    let channels: number;
    if (colorType === 6) {
        channels = 4; // RGBA
    } else if (colorType === 2) {
        channels = 3; // RGB
    } else if (colorType === 4) {
        channels = 2; // Grayscale + Alpha
    } else if (colorType === 0) {
        channels = 1; // Grayscale
    } else {
        throw new Error(`Unsupported PNG colorType=${colorType}`);
    }

    const inflated = zlib.inflateSync(Buffer.concat(idatChunks));
    const stride = width * channels;
    const expectedLen = height * (stride + 1);
    if (inflated.length < expectedLen) {
        throw new Error(`Truncated PNG IDAT stream: got ${inflated.length}, expected ${expectedLen}`);
    }

    const reconstructed = new Uint8Array(height * stride);
    for (let y = 0; y < height; y++) {
        const filterType = inflated[y * (stride + 1)];
        const rowSrcOffset = y * (stride + 1) + 1;
        const rowDstOffset = y * stride;

        for (let i = 0; i < stride; i++) {
            const raw = inflated[rowSrcOffset + i];
            const left = i >= channels ? reconstructed[rowDstOffset + i - channels] : 0;
            const up = y > 0 ? reconstructed[rowDstOffset - stride + i] : 0;
            const upLeft = y > 0 && i >= channels ? reconstructed[rowDstOffset - stride + i - channels] : 0;

            let val: number;
            if (filterType === 0) {
                val = raw;
            } else if (filterType === 1) {
                val = (raw + left) & 0xff;
            } else if (filterType === 2) {
                val = (raw + up) & 0xff;
            } else if (filterType === 3) {
                val = (raw + ((left + up) >> 1)) & 0xff;
            } else if (filterType === 4) {
                val = (raw + paethPredictor(left, up, upLeft)) & 0xff;
            } else {
                throw new Error(`Unsupported PNG scanline filter type: ${filterType}`);
            }
            reconstructed[rowDstOffset + i] = val;
        }
    }

    const rgba = new Uint8Array(width * height * 4);
    for (let p = 0; p < width * height; p++) {
        const dst = p * 4;
        if (channels === 4) {
            const src = p * 4;
            rgba[dst] = reconstructed[src];
            rgba[dst + 1] = reconstructed[src + 1];
            rgba[dst + 2] = reconstructed[src + 2];
            rgba[dst + 3] = reconstructed[src + 3];
        } else if (channels === 3) {
            const src = p * 3;
            rgba[dst] = reconstructed[src];
            rgba[dst + 1] = reconstructed[src + 1];
            rgba[dst + 2] = reconstructed[src + 2];
            rgba[dst + 3] = 255;
        } else if (channels === 2) {
            const src = p * 2;
            const g = reconstructed[src];
            rgba[dst] = g;
            rgba[dst + 1] = g;
            rgba[dst + 2] = g;
            rgba[dst + 3] = reconstructed[src + 1];
        } else {
            const g = reconstructed[p];
            rgba[dst] = g;
            rgba[dst + 1] = g;
            rgba[dst + 2] = g;
            rgba[dst + 3] = 255;
        }
    }

    return { width, height, rgba };
}

function isOrangeBadgePixel(r: number, g: number, b: number, a: number): boolean {
    return a >= 128 && r >= 210 && g >= 115 && g <= 195 && b <= 90 && r - b >= 120;
}

/**
 * Counts orange badge pixels inside a UIKit-point rectangle by scaling coordinates
 * with the live device pixel ratio (`pngWidth / windowWidthPoints`).
 */
export function countOrangePixelsInRegion(
    pngBuffer: Buffer,
    regionInPoints: ScreenRect,
    windowWidthPoints: number,
    windowHeightPoints: number
): { orangePixels: number; totalPixels: number } {
    if (windowWidthPoints <= 0 || windowHeightPoints <= 0) {
        throw new Error(`Invalid window dimensions: ${windowWidthPoints}x${windowHeightPoints}`);
    }

    const { width, height, rgba } = decodePngRgba(pngBuffer);
    const scaleX = width / windowWidthPoints;
    const scaleY = height / windowHeightPoints;

    const x0 = Math.max(0, Math.floor(regionInPoints.x * scaleX));
    const y0 = Math.max(0, Math.floor(regionInPoints.y * scaleY));
    const x1 = Math.min(width, Math.ceil((regionInPoints.x + regionInPoints.width) * scaleX));
    const y1 = Math.min(height, Math.ceil((regionInPoints.y + regionInPoints.height) * scaleY));

    let orangePixels = 0;
    let totalPixels = 0;

    for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
            const idx = (y * width + x) * 4;
            totalPixels += 1;
            if (isOrangeBadgePixel(rgba[idx], rgba[idx + 1], rgba[idx + 2], rgba[idx + 3])) {
                orangePixels += 1;
            }
        }
    }

    return { orangePixels, totalPixels };
}

/**
 * Multi-frame visual detector for Flutter-painted orange pulsing invite dots on iOS.
 * - When `expectPresent: true`: returns `detected: true` as soon as any sampled frame meets `minOrangePixels`.
 * - When `expectPresent: false`: requires `sampleCount` consecutive frames below `minOrangePixels`
 *   so a pulsing animation trough cannot falsely pass as absent.
 */
export async function detectOrangeBadgeInRect(
    regionInPoints: ScreenRect,
    options: OrangeBadgeCheckOptions = {}
): Promise<OrangeBadgeSample> {
    const minOrangePixels = options.minOrangePixels ?? 12;
    const sampleCount = options.sampleCount ?? 5;
    const sampleIntervalMs = options.sampleIntervalMs ?? 300;
    const expectPresent = options.expectPresent ?? true;

    const windowRect = await driver.getWindowRect();
    let maxOrangePixels = 0;
    let lastTotalPixels = 0;
    let framesSampled = 0;
    let consecutiveAbsent = 0;
    let detected = false;

    const timeout = Math.max(3000, sampleCount * (sampleIntervalMs + 700) + 2000);

    try {
        await driver.waitUntil(
            async () => {
                const screenshotBase64 = await driver.takeScreenshot();
                const pngBuffer = Buffer.from(screenshotBase64, 'base64');
                const { orangePixels, totalPixels } = countOrangePixelsInRegion(
                    pngBuffer,
                    regionInPoints,
                    windowRect.width,
                    windowRect.height
                );

                framesSampled += 1;
                lastTotalPixels = totalPixels;
                if (orangePixels > maxOrangePixels) {
                    maxOrangePixels = orangePixels;
                }

                if (orangePixels >= minOrangePixels) {
                    detected = true;
                    consecutiveAbsent = 0;
                    if (expectPresent) {
                        return true;
                    }
                } else {
                    consecutiveAbsent += 1;
                    if (!expectPresent && consecutiveAbsent >= sampleCount) {
                        detected = false;
                        return true;
                    }
                }

                return framesSampled >= sampleCount;
            },
            {
                timeout,
                interval: sampleIntervalMs,
            }
        );
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (!/timeout|waitUntil/i.test(message) || framesSampled === 0) {
            throw err;
        }
        console.warn(`[iosBadgeDetector] Sampling window timed out after ${framesSampled} frame(s): ${message}`);
    }

    return {
        orangePixels: maxOrangePixels,
        totalPixels: lastTotalPixels,
        detected,
        framesSampled,
    };
}
