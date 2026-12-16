import { getEnv, requireDsbBillingWebEnv, type DsbBillingWebEnv } from '@config/env.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { DjangoAdminApi } from '@shared/api/common/djangoAdminApi.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { PromoCampaignsApi } from '@shared/api/dsb/promoCampaignsApi.js';
import { StorePromotionsApi } from '@shared/api/dsb/storePromotionsApi.js';
import type { CreatedCompanyLocation } from '@shared/api/dsb/schemas/storePromotions.schema.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import type { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { generateSyntheticPhone } from '@shared/helpers/contractorDataFactory.js';

export interface DsbPromoActorsContext {
    env: DsbBillingWebEnv;
    partnerApiKey?: string;
    tenantId: string;
    adminToken: string;
    agentToken: string;
    hrToken: string;
    contractorToken: string;
    storePromoApi: StorePromotionsApi;
    promoCampaignsApi: PromoCampaignsApi;
    ordersApi: OrdersApi;
    shiftsApi: ShiftsApi;
    invitesApi: InvitesApi;
    tenantsApi: TenantsApi;
    djangoAdmin: DjangoAdminApi | null;
}

export async function initDsbPromoActors(): Promise<DsbPromoActorsContext> {
    const dsbEnv = requireDsbBillingWebEnv();
    const fullEnv = getEnv();
    const authApi = new ToworkAuthApi(dsbEnv.apiUrl);

    const [adminLogin, agentLogin, hrLogin, contractorLogin] = await Promise.all([
        authApi.loginWithEmail(dsbEnv.adminEmail, dsbEnv.adminPassword),
        authApi.loginWithEmail(dsbEnv.agentEmail, dsbEnv.agentPassword),
        authApi.loginHrWithOtp(dsbEnv.hrPhone, dsbEnv.hrOtp),
        authApi.loginContractorWithOtp(dsbEnv.contractorPhone, dsbEnv.contractorOtp),
    ]);

    const authOverrides: ApiAuthOverrides = {
        hr: { phone: dsbEnv.hrPhone, otp: dsbEnv.hrOtp },
        agent: { email: dsbEnv.agentEmail, password: dsbEnv.agentPassword },
    };

    const storePromoApi = new StorePromotionsApi({
        baseUrl: dsbEnv.apiUrl,
        adminEmail: dsbEnv.adminEmail,
        adminPassword: dsbEnv.adminPassword,
        partnerApiKey: fullEnv.DSB_PARTNER_API_KEY,
    });
    const promoCampaignsApi = new PromoCampaignsApi({
        baseUrl: dsbEnv.apiUrl,
        adminEmail: dsbEnv.adminEmail,
        adminPassword: dsbEnv.adminPassword,
    });
    const ordersApi = new OrdersApi(dsbEnv.apiUrl, undefined, authOverrides);
    const shiftsApi = new ShiftsApi(dsbEnv.apiUrl, undefined, authOverrides);
    const invitesApi = new InvitesApi(dsbEnv.apiUrl, undefined, authOverrides);
    const tenantsApi = new TenantsApi(dsbEnv.apiUrl, undefined, authOverrides);
    const djangoAdmin = DjangoAdminApi.isConfigured('dsb') ? new DjangoAdminApi({ product: 'dsb' }) : null;

    const tenants = await tenantsApi.listTenantsForToken(adminLogin.token);
    const activeTenant = tenants.find((t) => t.is_current) ?? tenants[0];
    if (!activeTenant) {
        throw new Error('Could not resolve active DSB tenant for admin user');
    }

    return {
        env: dsbEnv,
        partnerApiKey: fullEnv.DSB_PARTNER_API_KEY,
        tenantId: activeTenant.id,
        adminToken: adminLogin.token,
        agentToken: agentLogin.token,
        hrToken: hrLogin.token,
        contractorToken: contractorLogin.token,
        storePromoApi,
        promoCampaignsApi,
        ordersApi,
        shiftsApi,
        invitesApi,
        tenantsApi,
        djangoAdmin,
    };
}

/**
 * Snapshots existing active/inactive store promotions for `promoMonth` and registers a
 * `CleanupRegistry` restore callback that deterministically restores the exact pre-test state.
 */
export async function snapshotAndRestoreMonthPromotions(
    storePromoApi: StorePromotionsApi,
    cleanup: CleanupRegistry,
    promoMonth: string
): Promise<string[]> {
    const before = await storePromoApi.list(promoMonth);
    const activeShopNumbersBefore = before.results.filter((r) => r.is_active).map((r) => r.shop.shop_number);

    cleanup.register(`Restore store-promotions for ${promoMonth}`, async () => {
        if (activeShopNumbersBefore.length > 0) {
            await storePromoApi.put({
                promo_month: promoMonth,
                dry_run: false,
                replace: true,
                shops: activeShopNumbersBefore.map((shop_number) => ({ shop_number, is_active: true })),
            });
            return;
        }
        const after = await storePromoApi.list(promoMonth);
        const currentlyActive = after.results.filter((r) => r.is_active).map((r) => r.shop.shop_number);
        if (currentlyActive.length > 0) {
            await storePromoApi.put({
                promo_month: promoMonth,
                dry_run: false,
                replace: true,
                shops: currentlyActive.map((shop_number) => ({ shop_number, is_active: false })),
            });
        }
    });

    return activeShopNumbersBefore;
}

export interface EphemeralLocationOptions {
    runTag: string;
    withShopNumber?: boolean;
    shopNumberPrefix?: string;
}

/**
 * Creates `count` ephemeral `AQATEST_PROMO_<runTag>_<n>` locations under the active tenant
 * and registers physical Django Admin cleanup (falling back to API soft-delete if needed).
 */
export async function createEphemeralPromoLocations(
    ctx: DsbPromoActorsContext,
    cleanup: CleanupRegistry,
    count: number,
    options: EphemeralLocationOptions
): Promise<CreatedCompanyLocation[]> {
    const clientTypeId = await ctx.storePromoApi.getFirstClientTypeId();
    const created: CreatedCompanyLocation[] = [];
    const withShopNumber = options.withShopNumber ?? true;
    const prefix = options.shopNumberPrefix ?? `AQP${options.runTag}`;

    for (let i = 0; i < count; i++) {
        const idx = String(i + 1).padStart(3, '0');
        const name = `AQATEST_PROMO_${options.runTag}_${idx}`;
        const shopNumber = withShopNumber ? `${prefix}${idx}` : '';
        const phone = generateSyntheticPhone();
        const loc = await ctx.storePromoApi.createCompanyLocation({
            name,
            clientTypeId,
            shopNumber,
            externalId: withShopNumber ? `EXT_${prefix}_${idx}` : '',
            contactName: `AQA Contact ${idx}`,
            contactEmail: `aqa.promo.${options.runTag.toLowerCase()}.${idx}@example.test`,
            contactPhone: phone,
            address: {
                city: 'Київ',
                street: 'Хрещатик',
                house_number: String((i % 90) + 1),
            },
        });
        created.push(loc);

        cleanup.register(`Cleanup ephemeral location ${name} (${loc.id})`, async () => {
            if (ctx.djangoAdmin) {
                const deleted = await ctx.djangoAdmin.hardDeleteTestClient(loc.id, 'AQATEST_PROMO_').catch(() => false);
                if (deleted) {
                    return;
                }
            }
            await ctx.storePromoApi.softDeleteCompanyLocation(loc.id).catch(() => undefined);
        });
    }

    return created;
}

/**
 * Registers cleanup for a created `PromoCampaign`: deletes pre-start (`scheduled`) campaigns via
 * `DELETE` (`204`), or deactivates started (`active`) campaigns via `POST /deactivate/`.
 */
export function registerCampaignCleanup(
    promoCampaignsApi: PromoCampaignsApi,
    cleanup: CleanupRegistry,
    campaignId: string,
    label?: string
): void {
    cleanup.register(label ?? `Cleanup promo campaign ${campaignId}`, async () => {
        const delRes = await promoCampaignsApi.deleteRaw(campaignId).catch(() => null);
        if (delRes && (delRes.status === 204 || delRes.status === 404)) {
            return;
        }
        await promoCampaignsApi.deactivateRaw(campaignId).catch(() => undefined);
    });
}

export async function resolveForeignClientIdOrFallback(
    ctx: DsbPromoActorsContext,
    fallbackUuid: string
): Promise<string> {
    const ownCompanies = await ctx.storePromoApi.listCompanies({ limit: 200 });
    const ownIds = new Set(ownCompanies.results.map((c) => c.id));
    if (!ctx.djangoAdmin) {
        return fallbackUuid;
    }
    return (await ctx.djangoAdmin.findForeignClientId(ownIds)) ?? fallbackUuid;
}
