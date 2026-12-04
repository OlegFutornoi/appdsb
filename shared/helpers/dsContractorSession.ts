import allure from '@wdio/allure-reporter';
import { requireMobileEnv } from '@config/env.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import { ProfileScreen } from '@ds/screens/ProfileScreen.js';
import { RegistrationScreen } from '@ds/screens/RegistrationScreen.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { generateContractorData, type GeneratedContractorData } from '@shared/helpers/contractorDataFactory.js';
import { ensureGuestBaseline } from '@shared/helpers/dsAppBaseline.js';
import { pollUntil } from '@shared/helpers/polling.js';

export interface DsSessionCategory {
    id: string;
    name: string;
}

export interface DsContractorContext {
    bundleId: string;
    phone: string;
    otp: string;
    contractorId: string;
    token: string;
    categories: DsSessionCategory[];
    profile: GeneratedContractorData;
}

/**
 * Per-test DS contractor lifecycle (fixture for `beforeEach` / `afterEach`).
 *
 * DS contractors are DELETED after each test, so every test must start from a clean, deterministic state:
 *   1. Relaunch app -> pass onboarding ONLY if it is shown (first launch / after reinstall).
 *   2. If a stale session is open: UI logout FIRST (never delete the backend user while the app is logged in).
 *   3. Delete the contractor by phone (idempotent) -> phone becomes unregistered.
 *   4. Register through the real UI (phone -> OTP -> profile form) with generated data.
 *   5. Resolve contractor id + API token for API-side setup/assertions.
 * Teardown: UI logout -> delete contractor via API. Safe to call even if `start()` failed halfway.
 */
export class DsContractorSession {
    private readonly home = new HomeScreen();
    private readonly loginModal = new LoginModalScreen();
    private readonly profile = new ProfileScreen();
    private readonly registration = new RegistrationScreen();

    private readonly bundleId: string;
    private readonly phone: string;
    private readonly otp: string;
    private readonly contractorsApi: ContractorsApi;
    private readonly authApi: ToworkAuthApi;
    private readonly categoriesCount: number;

    constructor(options: { categoriesCount?: number } = {}) {
        const env = requireMobileEnv();
        if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL || !env.DS_CONTRACTOR_2_PHONE || !env.DS_CONTRACTOR_2_OTP) {
            throw new Error('Missing DS_BUNDLE_ID, ADMIN_API_URL, DS_CONTRACTOR_2_PHONE, or DS_CONTRACTOR_2_OTP');
        }
        this.bundleId = env.DS_BUNDLE_ID;
        this.phone = env.DS_CONTRACTOR_2_PHONE;
        this.otp = env.DS_CONTRACTOR_2_OTP;
        this.contractorsApi = new ContractorsApi(env.ADMIN_API_URL);
        this.authApi = new ToworkAuthApi(env.ADMIN_API_URL);
        this.categoriesCount = options.categoriesCount ?? 2;
    }

    private async uiLogoutIfAuthenticated(): Promise<void> {
        if (!(await this.home.isGuest())) {
            await this.home.openProfileTab();
            await this.profile.logout();
        }
    }

    async start(): Promise<DsContractorContext> {
        return allure.step('DS session: onboarding -> clean state -> UI registration', async () => {
            await ensureGuestBaseline(this.bundleId);
            await this.contractorsApi.deleteByPhoneIfExists(this.phone);

            const profile = generateContractorData({ cityDesired: 'Київ' });
            const picked = await this.contractorsApi.getRandomLeafCategories(this.categoriesCount);
            const categories = picked.map((c) => ({ id: c.id, name: c.name }));

            await this.home.openLoginModal();
            await this.loginModal.enterPhoneAndContinue(this.phone);
            await this.loginModal.enterOtpDigitsOnly(this.otp);
            await this.registration.waitForLoaded();
            await this.registration.enterFullName(profile.fullName);
            await this.registration.selectCity(profile.cityDesired);
            await this.registration.selectSpecializations(categories.map((c) => c.name));
            await this.registration.tapSubmit();
            await this.loginModal.dismissBiometricAndRelaunch(this.bundleId);
            await this.home.waitForLoaded();

            const registered = await pollUntil(
                async () => {
                    const res = await this.contractorsApi.checkPhone(this.phone);
                    return res.exists && res.contractor_id ? res : null;
                },
                {
                    timeoutMs: 15_000,
                    intervalMs: 1000,
                    description: `DS contractor ${this.phone} to appear in CRM after UI registration`,
                }
            );
            const auth = await this.authApi.loginContractorWithOtp(this.phone, this.otp);

            return {
                bundleId: this.bundleId,
                phone: this.phone,
                otp: this.otp,
                contractorId: registered.contractor_id as string,
                token: auth.token,
                categories,
                profile,
            };
        });
    }

    async stop(): Promise<void> {
        await allure.step('DS session teardown: UI logout -> delete contractor', async () => {
            try {
                await relaunchApp(this.bundleId);
                await this.home.waitForLoaded(10_000);
                await this.uiLogoutIfAuthenticated();
            } catch (err) {
                console.warn(
                    '[ds-session] Best-effort UI logout failed:',
                    err instanceof Error ? err.message : String(err)
                );
            }
            await this.contractorsApi.deleteByPhoneIfExists(this.phone);
        });
    }
}
