import axios, { AxiosError, AxiosInstance, AxiosRequestConfig, create as createAxios } from 'axios';
import {
  deleteStoreToken,
  loadStoreToken,
  parseAndValidateQRPayload,
} from '@/security/secureVault';
import { resolveRolePermissions } from '@/security/rbac';
import {
  AuthUser,
  CourierDispatchInput,
  CourierDispatchResult,
  FraudCheckResult,
  RBACPermission,
  StoreProfile,
} from '@/types/domain';
import { buildTenantId, normalizeBaseUrl, nowIsoUtc } from '@/utils/bd-format';
import { parseBdCourierFraudResponse } from './mappers';

export interface TenantScopedRequestConfig extends AxiosRequestConfig {
  tenantId?: string;
  baseUrlOverride?: string;
  serverStoreIdOverride?: number;
  idempotencyKey?: string;
}

export class StaleTenantResponseError extends Error {
  constructor(requestTenantId: string, activeTenantId: string | null) {
    super(`Discarded stale response for ${requestTenantId}; active tenant is ${activeTenantId}`);
    this.name = 'StaleTenantResponseError';
  }
}

let activeContextProvider: () => {
  activeTenantId: string | null;
  activeProfile: StoreProfile | null;
  onUnauthorized?: (tenantId: string) => void;
} = () => ({ activeTenantId: null, activeProfile: null });

export function bindApiSessionProvider(provider: typeof activeContextProvider): void {
  activeContextProvider = provider;
}

const rawClient: AxiosInstance = createAxios({
  timeout: 15000,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
});

rawClient.interceptors.request.use(async (config) => {
  const ext = config as TenantScopedRequestConfig & {
    _requestTenantId?: string;
  };
  const { activeTenantId, activeProfile } = activeContextProvider();
  const targetTenantId = ext.tenantId ?? activeTenantId;

  if (targetTenantId) {
    ext._requestTenantId = targetTenantId;
    const token = await loadStoreToken(targetTenantId);
    if (token) {
      config.headers = config.headers ?? {};
      config.headers.Authorization = `Bearer ${token}`;
    }
  }

  const baseUrl = ext.baseUrlOverride ?? activeProfile?.baseUrl;
  if (baseUrl) {
    config.baseURL = normalizeBaseUrl(baseUrl);
  }

  const storeId = ext.serverStoreIdOverride ?? activeProfile?.serverStoreId;
  if (storeId) {
    config.headers = config.headers ?? {};
    config.headers['X-Store-Id'] = String(storeId);
  }

  if (ext.idempotencyKey) {
    config.headers = config.headers ?? {};
    config.headers['X-Idempotency-Key'] = ext.idempotencyKey;
  }

  return config;
});

rawClient.interceptors.response.use(
  (response) => {
    const ext = response.config as TenantScopedRequestConfig & {
      _requestTenantId?: string;
      _skipTenantFence?: boolean;
    };
    if (!ext._skipTenantFence && ext._requestTenantId) {
      const { activeTenantId } = activeContextProvider();
      if (activeTenantId && ext._requestTenantId !== activeTenantId) {
        return Promise.reject(new StaleTenantResponseError(ext._requestTenantId, activeTenantId));
      }
    }
    return response;
  },
  async (error: AxiosError) => {
    const status = error.response?.status;
    const ext = (error.config ?? {}) as TenantScopedRequestConfig & {
      _requestTenantId?: string;
    };
    if (status === 401 && ext._requestTenantId) {
      await deleteStoreToken(ext._requestTenantId);
      activeContextProvider().onUnauthorized?.(ext._requestTenantId);
    }
    return Promise.reject(error);
  }
);

export const apiClient = rawClient;

export interface StoreInfoResponse {
  name: string;
  base_url: string;
  currency: string;
  currency_symbol?: string;
  logo_url?: string | null;
  api_version?: string;
}

export async function fetchStoreInfo(baseUrl: string): Promise<StoreInfoResponse> {
  const normalized = normalizeBaseUrl(baseUrl);
  const { data } = await axios.get<StoreInfoResponse>(`${normalized}/api/v1/store-info`, {
    timeout: 10000,
    headers: { Accept: 'application/json' },
  });
  return data;
}

export interface AuthExchangeResult {
  token: string;
  profile: StoreProfile;
}

export async function loginWithCredentials(params: {
  baseUrl: string;
  email: string;
  password: string;
  deviceName: string;
  storeId?: number;
}): Promise<AuthExchangeResult> {
  const normalized = normalizeBaseUrl(params.baseUrl);
  const storeInfo = await fetchStoreInfo(normalized).catch(() => null);

  const { data } = await axios.post<{
    token: string;
    store_id: number;
    role: string;
    user: AuthUser;
  }>(
    `${normalized}/api/v1/auth/token`,
    {
      email: params.email.trim(),
      password: params.password,
      device_name: params.deviceName,
      store_id: params.storeId ?? 1,
    },
    { timeout: 15000, headers: { Accept: 'application/json', 'Content-Type': 'application/json' } }
  );

  const serverStoreId = Number(data.store_id || params.storeId || 1);
  const tenantId = buildTenantId(normalized, serverStoreId);
  const role = data.role || data.user.role || 'Staff';

  return {
    token: data.token,
    profile: {
      tenantId,
      serverStoreId,
      storeName: storeInfo?.name || normalized.replace(/^https?:\/\//i, ''),
      baseUrl: normalized,
      currency: storeInfo?.currency || 'BDT',
      currencySymbol: storeInfo?.currency_symbol || '৳',
      logoUrl: storeInfo?.logo_url ?? null,
      role,
      permissions: resolveRolePermissions(role, data.user.permissions),
      user: data.user,
      connectedAt: nowIsoUtc(),
      reauthRequired: false,
    },
  };
}

export async function pairWithQRCode(
  rawQrData: string,
  deviceName: string
): Promise<AuthExchangeResult> {
  const parsed = parseAndValidateQRPayload(rawQrData);

  const { data } = await axios.post<{
    token: string;
    store_id: number;
    role: string;
    user: AuthUser;
  }>(
    `${parsed.baseUrl}/api/v1/mobile/auth/qr-exchange`,
    {
      pairing_token: parsed.pairingToken,
      device_name: deviceName,
    },
    { timeout: 15000, headers: { Accept: 'application/json', 'Content-Type': 'application/json' } }
  );

  const serverStoreId = Number(data.store_id || parsed.storeId || 1);
  const tenantId = buildTenantId(parsed.baseUrl, serverStoreId);
  const role = data.role || data.user.role || 'Staff';

  return {
    token: data.token,
    profile: {
      tenantId,
      serverStoreId,
      storeName: parsed.storeName,
      baseUrl: parsed.baseUrl,
      currency: parsed.currency || 'BDT',
      currencySymbol: parsed.currency === 'USD' ? '$' : '৳',
      logoUrl: null,
      role,
      permissions: resolveRolePermissions(role, data.user.permissions),
      user: data.user,
      connectedAt: nowIsoUtc(),
      reauthRequired: false,
    },
  };
}

export async function registerExpoPushToken(
  profile: StoreProfile,
  expoPushToken: string,
  deviceOs: 'ios' | 'android'
): Promise<void> {
  await apiClient.request({
    method: 'POST',
    url: '/api/v1/mobile/devices',
    data: {
      expo_push_token: expoPushToken,
      device_os: deviceOs,
      store_id: profile.serverStoreId,
    },
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
    idempotencyKey: `push-reg-${profile.serverStoreId}-${expoPushToken.slice(-16)}`,
  } as TenantScopedRequestConfig);
}

export async function checkCustomerFraudRatio(
  profile: StoreProfile,
  phone: string
): Promise<FraudCheckResult> {
  const { data } = await apiClient.request<{ result?: Record<string, unknown> }>({
    method: 'POST',
    url: '/api/v1/mobile/orders/check-fraud',
    data: { phone },
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
    idempotencyKey: `fraud-${profile.serverStoreId}-${phone}-${Math.floor(Date.now() / 60000)}`,
  } as TenantScopedRequestConfig);
  return parseBdCourierFraudResponse(data?.result ?? (data as Record<string, unknown>), phone);
}

export async function dispatchOrderToCourier(
  profile: StoreProfile,
  orderId: number,
  input: CourierDispatchInput,
  idempotencyKey: string
): Promise<CourierDispatchResult> {
  const { data } = await apiClient.request<{
    courier?: {
      consignment_id?: string;
      tracking_code?: string;
      courier_status?: string;
    };
  }>({
    method: 'POST',
    url: `/api/v1/mobile/orders/${orderId}/send-to-courier`,
    data: {
      provider: input.provider,
      note: input.note,
      city_id: input.cityId,
      zone_id: input.zoneId,
      area_id: input.areaId,
    },
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
    idempotencyKey,
  } as TenantScopedRequestConfig);

  return {
    provider: input.provider,
    consignmentId: data?.courier?.consignment_id ?? '',
    trackingCode: data?.courier?.tracking_code ?? '',
    courierStatus: data?.courier?.courier_status ?? 'in_review',
  };
}

export async function fetchStoreHQPulse(profile: StoreProfile): Promise<import('@/types/domain').MobileHQPulse> {
  const { data } = await apiClient.request<import('@/types/domain').MobileHQPulse>({
    method: 'GET',
    url: '/api/v1/mobile/hq/pulse',
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
    timeout: 12000,
  } as TenantScopedRequestConfig);
  return {
    ...data,
    tenant_id: profile.tenantId,
    store_name: profile.storeName,
    currency_symbol: profile.currencySymbol,
  };
}

export async function fetchHQAnomalies(
  profile: StoreProfile
): Promise<import('@/types/domain').MobileAnomaly[]> {
  const { data } = await apiClient.request<{ data?: import('@/types/domain').MobileAnomaly[] }>({
    method: 'GET',
    url: '/api/v1/mobile/hq/anomalies',
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
    timeout: 12000,
  } as TenantScopedRequestConfig);
  return Array.isArray(data?.data) ? data.data : [];
}

export async function resolveHQAnomaly(
  profile: StoreProfile,
  anomalyId: number
): Promise<void> {
  await apiClient.request({
    method: 'POST',
    url: `/api/v1/mobile/hq/anomalies/${anomalyId}/resolve`,
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
    idempotencyKey: `resolve-anomaly-${profile.serverStoreId}-${anomalyId}`,
  } as TenantScopedRequestConfig);
}

export async function fetchCurrentUserPermissions(
  profile: StoreProfile
): Promise<{ role: string; permissions: RBACPermission[]; user?: AuthUser } | null> {
  try {
    const { data } = await apiClient.request<{
      role?: string;
      permissions?: string[];
      user?: AuthUser;
    }>({
      method: 'GET',
      url: '/api/v1/auth/user',
      tenantId: profile.tenantId,
      baseUrlOverride: profile.baseUrl,
      serverStoreIdOverride: profile.serverStoreId,
      timeout: 8000,
    } as TenantScopedRequestConfig);
    const nextRole = data?.role || profile.role;
    const rawPerms = data?.permissions ?? data?.user?.permissions ?? null;
    return {
      role: nextRole,
      permissions: resolveRolePermissions(nextRole, rawPerms),
      user: data?.user,
    };
  } catch {
    return null;
  }
}

export async function fetchWmsStocks(profile: StoreProfile) {
  const { data } = await apiClient.request<{ warehouses: any[]; stocks: any[]; low_stock: any[] }>({
    method: 'GET',
    url: '/api/v1/mobile/wms/stocks',
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
  } as TenantScopedRequestConfig);
  return data;
}

export async function submitWmsScanAction(
  profile: StoreProfile,
  payload: { mode: string; code: string; warehouse_id?: number; qty?: number; condition?: string; photo_b64?: string; note?: string }
) {
  const { data } = await apiClient.request({
    method: 'POST',
    url: '/api/v1/mobile/wms/scan-action',
    data: payload,
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
    idempotencyKey: `wms-scan-${Date.now()}`,
  } as TenantScopedRequestConfig);
  return data;
}

export async function generateMobileDraftPO(profile: StoreProfile) {
  const { data } = await apiClient.request<{ success: boolean; created_count: number }>({
    method: 'POST',
    url: '/api/v1/mobile/wms/draft-po',
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
    idempotencyKey: `wms-po-${Date.now()}`,
  } as TenantScopedRequestConfig);
  return data;
}

export async function fetchFinancePulse(profile: StoreProfile) {
  const { data } = await apiClient.request<{ today: any; month_30: any; accounts: any[] }>({
    method: 'GET',
    url: '/api/v1/mobile/finance/pulse',
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
  } as TenantScopedRequestConfig);
  return data;
}

export async function logMobileExpense(
  profile: StoreProfile,
  payload: { account_id?: number; category: string; title: string; amount: number; original_currency: string; receipt_b64?: string }
) {
  const { data } = await apiClient.request({
    method: 'POST',
    url: '/api/v1/mobile/finance/expenses',
    data: payload,
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
    idempotencyKey: `fin-exp-${Date.now()}`,
  } as TenantScopedRequestConfig);
  return data;
}

export async function logMobileAdSpend(
  profile: StoreProfile,
  payload: { platform: string; campaign_name: string; spend_amount: number }
) {
  const { data } = await apiClient.request({
    method: 'POST',
    url: '/api/v1/mobile/marketing/ad-spend',
    data: payload,
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
    idempotencyKey: `mkt-ad-${Date.now()}`,
  } as TenantScopedRequestConfig);
  return data;
}

export async function fetchCustomer360(profile: StoreProfile, phone: string) {
  const { data } = await apiClient.request<{ profile: any; orders: any[] }>({
    method: 'GET',
    url: `/api/v1/mobile/crm/customers/${encodeURIComponent(phone)}`,
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
  } as TenantScopedRequestConfig);
  return data;
}

export async function fetchSupportTickets(profile: StoreProfile) {
  const { data } = await apiClient.request<{ tickets: any[] }>({
    method: 'GET',
    url: '/api/v1/mobile/crm/tickets',
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
  } as TenantScopedRequestConfig);
  return data?.tickets ?? [];
}

export async function resolveSupportTicket(profile: StoreProfile, ticketId: number, resolutionNote: string) {
  const { data } = await apiClient.request({
    method: 'POST',
    url: `/api/v1/mobile/crm/tickets/${ticketId}/resolve`,
    data: { resolution_note: resolutionNote },
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
    idempotencyKey: `crm-tkt-${ticketId}`,
  } as TenantScopedRequestConfig);
  return data;
}

export async function fetchCashflowBaseline(profile: StoreProfile) {
  const { data } = await apiClient.request<any>({
    method: 'GET',
    url: '/api/v1/mobile/cashflow/baseline',
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
  } as TenantScopedRequestConfig);
  return data;
}

export async function fetchUserThemePreferences(
  profile: StoreProfile
): Promise<Record<string, unknown> | null> {
  const { data } = await apiClient.request<
    { theme_preferences?: Record<string, unknown> } & Record<string, unknown>
  >({
    method: 'GET',
    url: '/api/v1/user/preferences/theme',
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
  } as TenantScopedRequestConfig);
  if (data && typeof data.theme_preferences === 'object' && data.theme_preferences !== null) {
    return data.theme_preferences;
  }
  return data ?? null;
}

export async function fetchDeveloperOverview(profile: StoreProfile) {
  const { data } = await apiClient.request<any>({
    method: 'GET',
    url: '/api/mobile/v1/developer/overview',
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
  } as TenantScopedRequestConfig);
  return data;
}

export async function rollbackMobileTheme(profile: StoreProfile, themeId: number, versionId: number) {
  const { data } = await apiClient.request<any>({
    method: 'POST',
    url: `/api/mobile/v1/themes/${themeId}/rollback/${versionId}`,
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
    idempotencyKey: `m13-rb-${themeId}-${versionId}-${Date.now()}`,
  } as TenantScopedRequestConfig);
  return data;
}

export async function revokeMobileAPIKey(profile: StoreProfile, keyId: number) {
  const { data } = await apiClient.request<any>({
    method: 'POST',
    url: `/api/mobile/v1/api-keys/${keyId}/revoke`,
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
    idempotencyKey: `m13-rev-${keyId}-${Date.now()}`,
  } as TenantScopedRequestConfig);
  return data;
}

export async function replayMobileWebhook(profile: StoreProfile, deliveryId: number) {
  const { data } = await apiClient.request<any>({
    method: 'POST',
    url: `/api/mobile/v1/webhooks/deliveries/${deliveryId}/replay`,
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
    idempotencyKey: `m13-rep-${deliveryId}-${Date.now()}`,
  } as TenantScopedRequestConfig);
  return data;
}

export async function updateMobileMCPToggles(profile: StoreProfile, toggles: Record<string, boolean>) {
  const { data } = await apiClient.request<any>({
    method: 'PATCH',
    url: '/api/mobile/v1/mcp/toggles',
    data: toggles,
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
    idempotencyKey: `m13-mcp-${Date.now()}`,
  } as TenantScopedRequestConfig);
  return data;
}

export async function updateUserThemePreferences(
  profile: StoreProfile,
  prefs: Record<string, unknown>
) {
  const { data } = await apiClient.request<{ theme_preferences?: Record<string, unknown> }>({
    method: 'PATCH',
    url: '/api/v1/user/preferences/theme',
    data: prefs,
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
  } as TenantScopedRequestConfig);
  return data?.theme_preferences ?? data ?? null;
}
