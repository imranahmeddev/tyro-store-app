import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '../store/authStore';
import { useNetworkStore } from '../store/networkStore';
import {
  buildCacheKey,
  enqueueMutation,
  getCachedResponse,
  processSyncQueue,
  saveCachedResponse,
} from '../db/sqliteEngine';

export const apiClient = axios.create({
  timeout: 15000,
  headers: {
    'Accept': 'application/json',
    'Content-Type': 'application/json',
  },
});

const NON_QUEUEABLE_PATHS = ['/api/v1/auth/', '/api/v1/products/media', '/api/v1/update/', '/api/v1/devices/'];

function isQueueableMutation(method?: string, url?: string): boolean {
  const m = (method || '').toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(m)) return false;
  const u = url || '';
  return !NON_QUEUEABLE_PATHS.some((prefix) => u.includes(prefix));
}

/**
 * Request Interceptor:
 * - Dynamically binds the active store's URL as baseURL if relative path used
 * - Injects the Sanctum Bearer token for the active store profile
 */
apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const authStore = useAuthStore.getState();
    const activeStore = authStore.getActiveStore();

    if (activeStore) {
      if (!config.baseURL && !/^https?:\/\//i.test(config.url || '')) {
        config.baseURL = activeStore.store_url;
      }

      if (activeStore.access_token) {
        config.headers.set('Authorization', `Bearer ${activeStore.access_token}`);
      }
    }

    return config;
  },
  (error: AxiosError) => {
    return Promise.reject(error);
  }
);

/**
 * Response Interceptor:
 * - Persists successful GET responses to SQLite offline cache
 * - Serves SQLite cached data seamlessly when offline (no error screen!)
 * - Queues offline mutations in Conflict-Free SQLite sync_queue
 * - Handles HTTP 401 Unauthorized globally
 */
apiClient.interceptors.response.use(
  (response) => {
    const method = (response.config?.method || 'GET').toUpperCase();
    const activeStore = useAuthStore.getState().getActiveStore();
    if (method === 'GET' && activeStore && response.config?.url) {
      const cacheKey = buildCacheKey(activeStore.id, response.config.url, response.config.params);
      saveCachedResponse(activeStore.id, cacheKey, response.data);
    }
    return response;
  },
  async (error: AxiosError) => {
    if (error.response?.status === 401) {
      console.warn('[API Client] Unauthorized 401 detected. Revoking active session.');
      const authStore = useAuthStore.getState();
      const activeStore = authStore.getActiveStore();

      if (activeStore) {
        await authStore.logout();
      }
      return Promise.reject(error);
    }

    // Network / Offline Error (no HTTP response received from server)
    const isNetworkErr = !error.response;
    const activeStore = useAuthStore.getState().getActiveStore();
    const method = (error.config?.method || 'GET').toUpperCase();

    if (isNetworkErr && activeStore && error.config?.url) {
      useNetworkStore.getState().setOffline(true);

      // 1. Offline GET -> Serve last saved SQLite data transparently
      if (method === 'GET') {
        const cacheKey = buildCacheKey(activeStore.id, error.config.url, error.config.params);
        const cached = getCachedResponse(activeStore.id, cacheKey);
        if (cached) {
          return Promise.resolve({
            data: cached.payload,
            status: 200,
            statusText: 'OK (Offline Cache)',
            headers: { 'x-offline-cache': '1', 'x-cached-at': String(cached.updated_at) },
            config: error.config,
          });
        }
      }

      // 2. Offline Mutation -> Enqueue in SQLite Sync Queue for Conflict-Free Auto-Sync
      if (isQueueableMutation(method, error.config.url)) {
        let parsedBody: unknown = error.config.data;
        if (typeof parsedBody === 'string') {
          try {
            parsedBody = JSON.parse(parsedBody);
          } catch (_) {}
        }
        const idempotencyKey = enqueueMutation(
          activeStore.id,
          method,
          error.config.url,
          parsedBody
        );
        useNetworkStore.getState().refreshPendingCount(activeStore.id);

        return Promise.resolve({
          data: {
            success: true,
            offline_queued: true,
            idempotency_key: idempotencyKey,
            message: 'Saved offline. Will auto-sync when connection is restored.',
          },
          status: 202,
          statusText: 'Accepted (Offline Queued)',
          headers: { 'x-offline-queued': '1' },
          config: error.config,
        });
      }
    }

    return Promise.reject(error);
  }
);

export async function replayOfflineMutations(): Promise<{ synced: number; failed: number }> {
  const net = useNetworkStore.getState();
  const activeStore = useAuthStore.getState().getActiveStore();
  if (net.isSyncing || !activeStore) {
    return { synced: 0, failed: 0 };
  }

  net.setSyncing(true);
  try {
    const result = await processSyncQueue(async (item) => {
      const store = useAuthStore.getState().stores.find((s) => s.id === item.store_id);
      if (!store) return;

      let parsedPayload: unknown = undefined;
      if (item.payload) {
        try {
          parsedPayload = JSON.parse(item.payload);
        } catch {
          const err: any = new Error('Corrupted offline payload');
          err.response = { status: 422 };
          throw err;
        }
      }
      await axios({
        method: item.method as any,
        baseURL: store.store_url,
        url: item.url,
        data: parsedPayload,
        timeout: 15000,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${store.access_token}`,
          'X-Idempotency-Key': item.idempotency_key,
        },
      });
    });

    net.refreshPendingCount(activeStore.id);
    if (result.synced > 0) {
      net.markSynced();
    }
    return result;
  } finally {
    net.setSyncing(false);
  }
}

export default apiClient;
