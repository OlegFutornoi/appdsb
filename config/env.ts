import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

const emptyToUndefined = (v: unknown): unknown => (typeof v === 'string' && v.trim() === '' ? undefined : v);

const envSchema = z.object({
    // Target Environment
    TEST_ENV: z.preprocess(
        (v) => (typeof v === 'string' && v.trim() ? v.trim().toLowerCase() : undefined),
        z.enum(['dev', 'staging', 'prod']).default('dev')
    ),

    // Real iOS Device (optional globally so headless Admin API/Web tests run without an iPhone)
    IOS_DEVICE_NAME: z.string().min(1).default('iPhone'),
    IOS_PLATFORM_VERSION: z.string().optional(),
    IOS_UDID: z.string().optional(),

    // TestFlight App Bundle IDs
    DS_BUNDLE_ID: z.string().optional(),
    DSB_BUNDLE_ID: z.string().optional(),

    // Xcode Signing (WDA)
    XCODE_ORG_ID: z.string().optional(),
    XCODE_SIGNING_ID: z.string().default('Apple Development'),
    WDA_BUNDLE_ID: z.string().optional(),

    // Appium Server
    APPIUM_HOST: z.string().default('127.0.0.1'),
    APPIUM_PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().default(4723)),

    // Manager Admin Cabinet & Towork API
    ADMIN_API_URL: z.string().url().optional().or(z.literal('')),
    CRM_WEB_URL: z.string().url().optional().or(z.literal('')),
    BUSINESS_WEB_URL: z.string().url().optional().or(z.literal('')),
    DJANGO_ADMIN_URL: z.string().url().optional().or(z.literal('')),
    DS_SWAGGER_URL: z.string().url().optional().or(z.literal('')),
    NETPEAK_ORDERS_CSV_URL: z.string().url().optional().or(z.literal('')),

    // Role Credentials
    DJANGO_ADMIN_USER: z.string().optional(),
    DJANGO_ADMIN_PASSWORD: z.string().optional(),
    CRM_AGENT_EMAIL: z.string().optional(),
    CRM_AGENT_PASSWORD: z.string().optional(),
    CRM_SUPERVISOR_EMAIL: z.string().optional(),
    CRM_SUPERVISOR_PASSWORD: z.string().optional(),
    CRM_SALES_EMAIL: z.string().optional(),
    CRM_SALES_PASSWORD: z.string().optional(),
    DASHBOARD_EMAIL: z.string().optional(),
    DASHBOARD_PASSWORD: z.string().optional(),
    HR_PHONE: z.string().optional(),
    HR_OTP: z.string().optional(),
    HR_SUPERVISOR_PHONE: z.string().optional(),
    DS_CONTRACTOR_PHONE: z.string().optional(),
    DS_CONTRACTOR_OTP: z.string().optional(),
    DS_CONTRACTOR_1_PHONE: z.string().optional(),
    DS_CONTRACTOR_1_OTP: z.string().optional(),
    DS_CONTRACTOR_2_PHONE: z.string().optional(),
    DS_CONTRACTOR_2_OTP: z.string().optional(),

    // DSB (До Справи Бізнес) URLs & Role Credentials
    DSB_ADMIN_API_URL: z.string().url().optional().or(z.literal('')),
    DSB_CRM_WEB_URL: z.string().url().optional().or(z.literal('')),
    DSB_BUSINESS_WEB_URL: z.string().url().optional().or(z.literal('')),
    DSB_DJANGO_ADMIN_URL: z.string().url().optional().or(z.literal('')),
    DSB_SWAGGER_URL: z.string().url().optional().or(z.literal('')),
    DSB_DJANGO_ADMIN_USER: z.string().optional(),
    DSB_DJANGO_ADMIN_PASSWORD: z.string().optional(),
    DSB_FORA_ADMIN_EMAIL: z.string().optional(),
    DSB_FORA_ADMIN_PASSWORD: z.string().optional(),
    DSB_FORA_AGENT_EMAIL: z.string().optional(),
    DSB_FORA_AGENT_PASSWORD: z.string().optional(),
    DSB_FORA_HR_PHONE: z.string().optional(),
    DSB_FORA_HR_OTP: z.string().optional(),
    DSB_FORA_SUPERVISOR_PHONE: z.string().optional(),
    DSB_FORA_SUPERVISOR_OTP: z.string().optional(),
    DSB_FORA_SUPERVISOR_NAME: z.string().optional(),
    DSB_FORA_SUPERVISOR_EMAIL: z.string().optional(),
    DSB_FORA_DESTINATION_HR_PHONE: z.string().optional(),
    DSB_FORA_DESTINATION_HR_OTP: z.string().optional(),
    DSB_ALLOWED_VACANCIES: z.string().optional(),
    DSB_PARTNER_API_KEY: z.string().optional(),
    DSB_CONTRACTOR_1_PHONE: z.string().optional(),
    DSB_CONTRACTOR_1_OTP: z.string().optional(),
    DSB_CONTRACTOR_2_PHONE: z.string().optional(),
    DSB_CONTRACTOR_2_OTP: z.string().optional(),
    DSB_CONTRACTOR_3_PHONE: z.string().optional(),
    DSB_CONTRACTOR_3_OTP: z.string().optional(),
    DSB_CONTRACTOR_4_PHONE: z.string().optional(),
    DSB_CONTRACTOR_4_OTP: z.string().optional(),
    DSB_CONTRACTOR_ND_PHONE: z.string().optional(),
    DSB_CONTRACTOR_ND_OTP: z.string().optional(),

    // demo-tenant-credentials (Озерний торг)
    DSB_DEMO_ADMIN_EMAIL: z.string().optional(),
    DSB_DEMO_ADMIN_PASSWORD: z.string().optional(),
    DSB_DEMO_AGENT_EMAIL: z.string().optional(),
    DSB_DEMO_AGENT_PASSWORD: z.string().optional(),
    DSB_DEMO_HR_NYVA_EMAIL: z.string().optional(),
    DSB_DEMO_HR_NYVA_PASSWORD: z.string().optional(),
    DSB_DEMO_SUPERVISOR_NYVA_EMAIL: z.string().optional(),
    DSB_DEMO_SUPERVISOR_NYVA_PASSWORD: z.string().optional(),
    DSB_DEMO_HR_SAD_EMAIL: z.string().optional(),
    DSB_DEMO_HR_SAD_PASSWORD: z.string().optional(),
    DSB_DEMO_CONTRACTOR_PHONE: z.string().optional(),
    DSB_DEMO_CONTRACTOR_OTP: z.string().optional(),

    // Shift & E2E Timing Settings (centralized defaults, overridable via .env / CLI)
    SHIFT_START_OFFSET_MINUTES: z.preprocess(emptyToUndefined, z.coerce.number().int().min(0).max(1440).default(5)),
    SHIFT_DURATION_HOURS: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(24).default(4)),
    SHIFT_DAYS_COUNT: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(30).default(1)),
    SHIFT_WORK_HOLD_SECONDS: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(3600).default(15)),
    CLEANUP_AFTER_TEST: z
        .preprocess(emptyToUndefined, z.enum(['true', 'false']).default('false'))
        .transform((v) => v === 'true'),

    // Diagnostics & Reporting
    RECORD_VIDEO: z
        .preprocess(emptyToUndefined, z.enum(['true', 'false']).default('true'))
        .transform((v) => v === 'true'),
    VIDEO_DIR: z.preprocess(emptyToUndefined, z.string().min(1).default('TaskVideo')),
    SHOW_XCODE_LOG: z
        .preprocess(emptyToUndefined, z.enum(['true', 'false']).default('false'))
        .transform((v) => v === 'true'),
    PERPLEXITY_API_KEY: z.string().optional(),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

/**
 * Precedence (highest to lowest):
 * 1. Shell / CLI environment variables
 * 2. .env.<TEST_ENV> (environment-specific URLs & credentials)
 * 3. .env (shared local device / WDA defaults)
 */
function loadEnvFiles(): void {
    const root = process.cwd();
    const baseEnvPath = path.join(root, '.env');

    let targetEnv = process.env.TEST_ENV;
    if (!targetEnv && fs.existsSync(baseEnvPath)) {
        const parsedBase = dotenv.parse(fs.readFileSync(baseEnvPath, 'utf8'));
        targetEnv = parsedBase.TEST_ENV;
    }
    targetEnv = (targetEnv || 'dev').toLowerCase();

    const targetEnvPath = path.join(root, `.env.${targetEnv}`);
    if (fs.existsSync(targetEnvPath)) {
        dotenv.config({ path: targetEnvPath, override: false });
    }
    if (fs.existsSync(baseEnvPath)) {
        dotenv.config({ path: baseEnvPath, override: false });
    }
}

export function getEnv(): AppEnv {
    if (cachedEnv) {
        return cachedEnv;
    }

    loadEnvFiles();

    const parsed = envSchema.safeParse(process.env);
    if (!parsed.success) {
        const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
        throw new Error(`Invalid .env configuration:\n${issues}`);
    }

    cachedEnv = parsed.data;
    return cachedEnv;
}

export function requireMobileEnv(): AppEnv & { IOS_UDID: string; IOS_PLATFORM_VERSION: string } {
    const env = getEnv();
    if (!env.IOS_UDID) {
        throw new Error('Missing IOS_UDID in .env. Run `npm run devices` to get your iPhone UDID.');
    }
    if (!env.IOS_PLATFORM_VERSION) {
        throw new Error('Missing IOS_PLATFORM_VERSION in .env (e.g. 27.2.1).');
    }
    return env as AppEnv & { IOS_UDID: string; IOS_PLATFORM_VERSION: string };
}

export function requireShiftApiEnv(): AppEnv & {
    ADMIN_API_URL: string;
    DS_CONTRACTOR_2_PHONE: string;
    DS_CONTRACTOR_2_OTP: string;
} {
    const env = getEnv();
    if (!env.ADMIN_API_URL || !env.DS_CONTRACTOR_2_PHONE || !env.DS_CONTRACTOR_2_OTP) {
        throw new Error(`Missing ADMIN_API_URL or DS_CONTRACTOR_2_PHONE/OTP for ${env.TEST_ENV}`);
    }
    return env as AppEnv & {
        ADMIN_API_URL: string;
        DS_CONTRACTOR_2_PHONE: string;
        DS_CONTRACTOR_2_OTP: string;
    };
}

export function requireDualContractorApiEnv(): AppEnv & {
    ADMIN_API_URL: string;
    DS_CONTRACTOR_1_PHONE: string;
    DS_CONTRACTOR_1_OTP: string;
    DS_CONTRACTOR_2_PHONE: string;
    DS_CONTRACTOR_2_OTP: string;
} {
    const env = requireShiftApiEnv();
    if (!env.DS_CONTRACTOR_1_PHONE || !env.DS_CONTRACTOR_1_OTP) {
        throw new Error(`Missing DS_CONTRACTOR_1_PHONE/OTP for ${env.TEST_ENV}`);
    }
    return env as AppEnv & {
        ADMIN_API_URL: string;
        DS_CONTRACTOR_1_PHONE: string;
        DS_CONTRACTOR_1_OTP: string;
        DS_CONTRACTOR_2_PHONE: string;
        DS_CONTRACTOR_2_OTP: string;
    };
}

export interface DsbShiftApiEnv {
    apiUrl: string;
    envName: AppEnv['TEST_ENV'];
    slot: 1 | 2 | 'nd';
    hrPhone: string;
    hrOtp: string;
    agentEmail: string;
    agentPassword: string;
    tenantAdminEmail?: string;
    tenantAdminPassword?: string;
    contractorPhone: string;
    contractorOtp: string;
}

export function requireDsbShiftApiEnv(requestedSlot?: 1 | 2 | 'nd'): DsbShiftApiEnv {
    const env = getEnv();
    const envSlotRaw = process.env.DSB_CONTRACTOR_SLOT?.trim().toLowerCase();
    let slot: 1 | 2 | 'nd';
    if (envSlotRaw === 'nd') {
        slot = 'nd';
    } else if (requestedSlot !== undefined) {
        slot = requestedSlot;
    } else if (envSlotRaw) {
        const parsedSlot = Number(envSlotRaw);
        if (parsedSlot !== 1 && parsedSlot !== 2) {
            throw new Error(
                `Invalid DSB_CONTRACTOR_SLOT="${process.env.DSB_CONTRACTOR_SLOT}" for DSB shift flow. Expected 1, 2, or nd.`
            );
        }
        slot = parsedSlot;
    } else {
        slot = 1;
    }

    const contractorPhone =
        slot === 'nd'
            ? env.DSB_CONTRACTOR_ND_PHONE
            : slot === 2
              ? env.DSB_CONTRACTOR_2_PHONE
              : env.DSB_CONTRACTOR_1_PHONE;
    const contractorOtp =
        slot === 'nd' ? env.DSB_CONTRACTOR_ND_OTP : slot === 2 ? env.DSB_CONTRACTOR_2_OTP : env.DSB_CONTRACTOR_1_OTP;

    if (
        !env.DSB_ADMIN_API_URL ||
        !env.DSB_FORA_HR_PHONE ||
        !env.DSB_FORA_HR_OTP ||
        !env.DSB_FORA_AGENT_EMAIL ||
        !env.DSB_FORA_AGENT_PASSWORD ||
        !contractorPhone ||
        !contractorOtp
    ) {
        const slotLabel = slot === 'nd' ? 'ND' : String(slot);
        throw new Error(
            `Missing DSB_ADMIN_API_URL, DSB_FORA_HR_PHONE/OTP, DSB_FORA_AGENT_EMAIL/PASSWORD, or DSB_CONTRACTOR_${slotLabel}_PHONE/OTP for ${env.TEST_ENV}`
        );
    }
    return {
        apiUrl: env.DSB_ADMIN_API_URL,
        envName: env.TEST_ENV,
        slot,
        hrPhone: env.DSB_FORA_HR_PHONE,
        hrOtp: env.DSB_FORA_HR_OTP,
        agentEmail: env.DSB_FORA_AGENT_EMAIL,
        agentPassword: env.DSB_FORA_AGENT_PASSWORD,
        tenantAdminEmail: env.DSB_FORA_ADMIN_EMAIL,
        tenantAdminPassword: env.DSB_FORA_ADMIN_PASSWORD,
        contractorPhone,
        contractorOtp,
    };
}

export interface DsbPartnerBarcodeApiEnv {
    apiUrl: string;
    envName: AppEnv['TEST_ENV'];
    slot: 3 | 4;
    partnerApiKey: string;
    hrPhone: string;
    hrOtp: string;
    agentEmail: string;
    agentPassword: string;
    contractorPhone: string;
    contractorOtp: string;
}

export function requireDsbPartnerBarcodeApiEnv(requestedSlot?: 3 | 4): DsbPartnerBarcodeApiEnv {
    const env = getEnv();
    let slot: 3 | 4;
    if (requestedSlot !== undefined) {
        slot = requestedSlot;
    } else if (process.env.DSB_CONTRACTOR_SLOT) {
        const parsedSlot = Number(process.env.DSB_CONTRACTOR_SLOT);
        if (parsedSlot !== 3 && parsedSlot !== 4) {
            throw new Error(
                `Invalid DSB_CONTRACTOR_SLOT="${process.env.DSB_CONTRACTOR_SLOT}" for DSB partner barcode flow. Expected 3 or 4.`
            );
        }
        slot = parsedSlot;
    } else {
        slot = 3;
    }

    const hrPhone = env.DSB_FORA_DESTINATION_HR_PHONE ?? env.DSB_FORA_HR_PHONE;
    const hrOtp = env.DSB_FORA_DESTINATION_HR_OTP ?? env.DSB_FORA_HR_OTP;
    const contractorPhone = slot === 4 ? env.DSB_CONTRACTOR_4_PHONE : env.DSB_CONTRACTOR_3_PHONE;
    const contractorOtp = slot === 4 ? env.DSB_CONTRACTOR_4_OTP : env.DSB_CONTRACTOR_3_OTP;

    if (
        !env.DSB_ADMIN_API_URL ||
        !env.DSB_PARTNER_API_KEY ||
        !hrPhone ||
        !hrOtp ||
        !env.DSB_FORA_AGENT_EMAIL ||
        !env.DSB_FORA_AGENT_PASSWORD ||
        !contractorPhone ||
        !contractorOtp
    ) {
        throw new Error(
            `Missing DSB_ADMIN_API_URL, DSB_PARTNER_API_KEY, DSB_FORA_DESTINATION_HR_PHONE/OTP, DSB_FORA_AGENT_EMAIL/PASSWORD, or DSB_CONTRACTOR_${slot}_PHONE/OTP for ${env.TEST_ENV}`
        );
    }
    return {
        apiUrl: env.DSB_ADMIN_API_URL,
        envName: env.TEST_ENV,
        slot,
        partnerApiKey: env.DSB_PARTNER_API_KEY,
        hrPhone,
        hrOtp,
        agentEmail: env.DSB_FORA_AGENT_EMAIL,
        agentPassword: env.DSB_FORA_AGENT_PASSWORD,
        contractorPhone,
        contractorOtp,
    };
}

export interface DsbBillingApiEnv {
    apiUrl: string;
    envName: AppEnv['TEST_ENV'];
    adminEmail: string;
    adminPassword: string;
    agentEmail: string;
    agentPassword: string;
    hrPhone: string;
    hrOtp: string;
    contractorPhone: string;
    contractorOtp: string;
}

export function requireDsbBillingApiEnv(): DsbBillingApiEnv {
    const env = getEnv();
    if (
        !env.DSB_ADMIN_API_URL ||
        !env.DSB_FORA_ADMIN_EMAIL ||
        !env.DSB_FORA_ADMIN_PASSWORD ||
        !env.DSB_FORA_AGENT_EMAIL ||
        !env.DSB_FORA_AGENT_PASSWORD ||
        !env.DSB_FORA_HR_PHONE ||
        !env.DSB_FORA_HR_OTP ||
        !env.DSB_CONTRACTOR_1_PHONE ||
        !env.DSB_CONTRACTOR_1_OTP
    ) {
        throw new Error(
            `Missing DSB billing API env vars (DSB_ADMIN_API_URL, DSB_FORA_ADMIN_*, DSB_FORA_AGENT_*, DSB_FORA_HR_*, DSB_CONTRACTOR_1_*) for TEST_ENV=${env.TEST_ENV}`
        );
    }
    return {
        apiUrl: env.DSB_ADMIN_API_URL,
        envName: env.TEST_ENV,
        adminEmail: env.DSB_FORA_ADMIN_EMAIL,
        adminPassword: env.DSB_FORA_ADMIN_PASSWORD,
        agentEmail: env.DSB_FORA_AGENT_EMAIL,
        agentPassword: env.DSB_FORA_AGENT_PASSWORD,
        hrPhone: env.DSB_FORA_HR_PHONE,
        hrOtp: env.DSB_FORA_HR_OTP,
        contractorPhone: env.DSB_CONTRACTOR_1_PHONE,
        contractorOtp: env.DSB_CONTRACTOR_1_OTP,
    };
}

export interface DsbBillingWebEnv extends DsbBillingApiEnv {
    crmWebUrl: string;
}

export function requireDsbBillingWebEnv(): DsbBillingWebEnv {
    const base = requireDsbBillingApiEnv();
    const env = getEnv();
    if (!env.DSB_CRM_WEB_URL) {
        throw new Error(`Missing DSB_CRM_WEB_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return {
        ...base,
        crmWebUrl: env.DSB_CRM_WEB_URL.replace(/\/+$/, ''),
    };
}

export interface DsCrmWebEnv {
    apiUrl: string;
    crmWebUrl: string;
    envName: AppEnv['TEST_ENV'];
    agentEmail: string;
    agentPassword: string;
}

export function requireDsCrmWebEnv(): DsCrmWebEnv {
    const env = getEnv();
    if (!env.ADMIN_API_URL || !env.CRM_WEB_URL || !env.CRM_AGENT_EMAIL || !env.CRM_AGENT_PASSWORD) {
        throw new Error(
            `Missing DS CRM Web env vars (ADMIN_API_URL, CRM_WEB_URL, CRM_AGENT_EMAIL, CRM_AGENT_PASSWORD) for TEST_ENV=${env.TEST_ENV}`
        );
    }
    return {
        apiUrl: env.ADMIN_API_URL,
        crmWebUrl: env.CRM_WEB_URL.replace(/\/+$/, ''),
        envName: env.TEST_ENV,
        agentEmail: env.CRM_AGENT_EMAIL,
        agentPassword: env.CRM_AGENT_PASSWORD,
    };
}

export interface DsHrWebEnv {
    apiUrl: string;
    businessWebUrl: string;
    envName: AppEnv['TEST_ENV'];
    hrPhone: string;
    hrOtp: string;
}

export function requireDsHrWebEnv(): DsHrWebEnv {
    const env = getEnv();
    if (!env.ADMIN_API_URL || !env.BUSINESS_WEB_URL || !env.HR_PHONE || !env.HR_OTP) {
        throw new Error(
            `Missing DS HR Web env vars (ADMIN_API_URL, BUSINESS_WEB_URL, HR_PHONE, HR_OTP) for TEST_ENV=${env.TEST_ENV}`
        );
    }
    return {
        apiUrl: env.ADMIN_API_URL,
        businessWebUrl: env.BUSINESS_WEB_URL.replace(/\/+$/, ''),
        envName: env.TEST_ENV,
        hrPhone: env.HR_PHONE,
        hrOtp: env.HR_OTP,
    };
}
