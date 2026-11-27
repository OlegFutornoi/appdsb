import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
    IOS_DEVICE_NAME: z.string().min(1).default('iPhone'),
    IOS_PLATFORM_VERSION: z.string().min(1, 'IOS_PLATFORM_VERSION is required in .env'),
    IOS_UDID: z.string().min(1, 'IOS_UDID is required in .env (run `npm run devices`)'),
    DS_BUNDLE_ID: z.string().optional(),
    DSB_BUNDLE_ID: z.string().optional(),
    XCODE_ORG_ID: z.string().optional(),
    XCODE_SIGNING_ID: z.string().default('Apple Development'),
    WDA_BUNDLE_ID: z.string().optional(),
    APPIUM_HOST: z.string().default('127.0.0.1'),
    APPIUM_PORT: z.coerce.number().int().positive().default(4723),
    RECORD_VIDEO: z
        .enum(['true', 'false'])
        .default('true')
        .transform((v) => v === 'true'),
    SHOW_XCODE_LOG: z
        .enum(['true', 'false'])
        .default('false')
        .transform((v) => v === 'true'),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
    if (cachedEnv) {
        return cachedEnv;
    }

    const parsed = envSchema.safeParse(process.env);
    if (!parsed.success) {
        const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
        throw new Error(`Invalid .env configuration:\n${issues}`);
    }

    cachedEnv = parsed.data;
    return cachedEnv;
}
