import { AxiosError } from 'axios';
import { apiClient, TenantScopedRequestConfig } from '@/api/client';
import {
  mapServerAbandonedCheckout,
  mapServerOrder,
  mapServerProduct,
} from '@/api/mappers';
import { upsertAbandonedCheckouts } from '@/db/repositories/analyticsRepo';
import {
  markOrderSyncState,
  upsertOrdersFromServer,
} from '@/db/repositories/ordersRepo';
import {
  getEligiblePendingOutbox,
  markOutboxConflict,
  markOutboxFailed,
  markOutboxInFlight,
  removeOutboxItem,
  resetMutationWithNewIdempotencyKey,
  scheduleOutboxRetry,
} from '@/db/repositories/outboxRepo';
import {
  markProductSyncState,
  upsertProductsFromServer,
} from '@/db/repositories/productsRepo';
import { SQLiteExecutor } from '@/db/schema';
import { OrderRecord, OutboxMutation, ProductRecord, StoreProfile } from '@/types/domain';
import { nowIsoUtc } from '@/utils/bd-format';

const MAX_RETRIES = 10;
const BASE_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 60000;

export interface HttpMutationExecutor {
  execute(
    mutation: OutboxMutation,
    profile: StoreProfile
  ): Promise<{ status: number; data: Record<string, unknown> }>;
}

const defaultExecutor: HttpMutationExecutor = {
  async execute(mutation, profile) {
    const parsedBody = JSON.parse(mutation.payload) as Record<string, unknown>;
    try {
      const res = await apiClient.request<Record<string, unknown>>({
        method: mutation.method,
        url: mutation.endpoint,
        data: parsedBody,
        tenantId: profile.tenantId,
        baseUrlOverride: profile.baseUrl,
        serverStoreIdOverride: profile.serverStoreId,
        idempotencyKey: mutation.idempotencyKey,
        _skipTenantFence: true, // Outbox persists to its own store_id safely
      } as TenantScopedRequestConfig & { _skipTenantFence: boolean });
      return { status: res.status, data: res.data ?? {} };
    } catch (err) {
      const axErr = err as AxiosError<Record<string, unknown>>;
      if (axErr.response) {
        return {
          status: axErr.response.status,
          data: (axErr.response.data ?? {}) as Record<string, unknown>,
        };
      }
      throw err;
    }
  },
};

export function computeBackoffMs(retryCount: number, jitterMs = Math.random() * 500): number {
  const exp = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, retryCount));
  return Math.round(exp + jitterMs);
}

const activeReplayLocks = new Map<string, Promise<ReplaySummary>>();

export interface ReplaySummary {
  processed: number;
  succeeded: number;
  conflicts: number;
  failed: number;
  retried: number;
  stoppedOnAuth: boolean;
}

/**
 * Single-flight FIFO outbox replay for a specific store_id.
 */
export function replayOutboxForStore(
  db: SQLiteExecutor,
  profile: StoreProfile,
  executor: HttpMutationExecutor = defaultExecutor
): Promise<ReplaySummary> {
  const existing = activeReplayLocks.get(profile.tenantId);
  if (existing) return existing;

  const task = runReplayLoop(db, profile, executor).finally(() => {
    activeReplayLocks.delete(profile.tenantId);
  });
  activeReplayLocks.set(profile.tenantId, task);
  return task;
}

async function runReplayLoop(
  db: SQLiteExecutor,
  profile: StoreProfile,
  executor: HttpMutationExecutor
): Promise<ReplaySummary> {
  const summary: ReplaySummary = {
    processed: 0,
    succeeded: 0,
    conflicts: 0,
    failed: 0,
    retried: 0,
    stoppedOnAuth: false,
  };

  const nowIso = nowIsoUtc();
  const pending = await getEligiblePendingOutbox(db, profile.tenantId, nowIso);
  const blockedEntitiesThisRun = new Set<string>();

  for (const item of pending) {
    const entityKey = `${item.entityType}:${item.entityId}`;
    if (blockedEntitiesThisRun.has(entityKey)) {
      continue;
    }

    summary.processed++;
    await markOutboxInFlight(db, profile.tenantId, item.id);

    try {
      const response = await executor.execute(item, profile);

      if (response.status >= 200 && response.status < 300) {
        await db.withTransactionAsync(async () => {
          await removeOutboxItem(db, profile.tenantId, item.id);
          const serverRaw = response.data?.data as Record<string, unknown> | undefined;
          if (item.entityType === 'order') {
            const mapped = serverRaw ? mapServerOrder(serverRaw, profile.tenantId) : undefined;
            await markOrderSyncState(db, profile.tenantId, Number(item.entityId), 'synced', mapped);
          } else if (item.entityType === 'product') {
            const mapped = serverRaw ? mapServerProduct(serverRaw, profile.tenantId) : undefined;
            await markProductSyncState(db, profile.tenantId, Number(item.entityId), 'synced', mapped);
          }
        });
        summary.succeeded++;
        continue;
      }

      if (response.status === 409) {
        blockedEntitiesThisRun.add(entityKey);
        const message =
          (typeof response.data?.message === 'string' && response.data.message) ||
          'Server record was modified after your offline edit.';
        const serverRecordJson = JSON.stringify(response.data?.server_record ?? {});

        await db.withTransactionAsync(async () => {
          await markOutboxConflict(db, profile.tenantId, item.id, message, serverRecordJson);
          if (item.entityType === 'order') {
            await markOrderSyncState(db, profile.tenantId, Number(item.entityId), 'conflict');
          } else if (item.entityType === 'product') {
            await markProductSyncState(db, profile.tenantId, Number(item.entityId), 'conflict');
          }
        });
        summary.conflicts++;
        continue;
      }

      if (response.status === 401 || response.status === 403) {
        blockedEntitiesThisRun.add(entityKey);
        // Restore to pending so mutation is never lost while user re-authenticates
        await scheduleOutboxRetry(
          db,
          profile.tenantId,
          item.id,
          item.retryCount,
          nowIsoUtc(),
          `HTTP ${response.status}: Re-authentication required`
        );
        summary.stoppedOnAuth = true;
        break;
      }

      if (response.status >= 400 && response.status < 500 && response.status !== 429) {
        blockedEntitiesThisRun.add(entityKey);
        const errMsg =
          (typeof response.data?.message === 'string' && response.data.message) ||
          (typeof response.data?.error === 'string' && response.data.error) ||
          `HTTP ${response.status} validation error`;
        await markOutboxFailed(db, profile.tenantId, item.id, errMsg);
        summary.failed++;
        continue;
      }

      // 429 or 5xx transient server error -> exponential backoff & block dependent entity mutations
      blockedEntitiesThisRun.add(entityKey);
      await handleTransientFailure(
        db,
        profile.tenantId,
        item,
        `HTTP ${response.status} server error`,
        summary
      );
    } catch (err) {
      blockedEntitiesThisRun.add(entityKey);
      const msg = err instanceof Error ? err.message : 'Network error';
      await handleTransientFailure(db, profile.tenantId, item, msg, summary);
    }
  }

  return summary;
}

async function handleTransientFailure(
  db: SQLiteExecutor,
  storeId: string,
  item: OutboxMutation,
  errMsg: string,
  summary: ReplaySummary
): Promise<void> {
  const nextRetryCount = item.retryCount + 1;
  if (nextRetryCount > MAX_RETRIES) {
    await markOutboxFailed(db, storeId, item.id, `${errMsg} (max retries reached)`);
    summary.failed++;
    return;
  }
  const delayMs = computeBackoffMs(item.retryCount);
  const nextRetryAt = new Date(Date.now() + delayMs).toISOString();
  await scheduleOutboxRetry(db, storeId, item.id, nextRetryCount, nextRetryAt, errMsg);
  summary.retried++;
}

/**
 * 409 Conflict Resolution Option A: Accept Authoritative Server State.
 */
export async function resolveConflictAcceptServer(
  db: SQLiteExecutor,
  storeId: string,
  mutation: OutboxMutation
): Promise<void> {
  let serverRaw: Record<string, unknown> = {};
  if (mutation.conflictServerRecord) {
    try {
      serverRaw = JSON.parse(mutation.conflictServerRecord) as Record<string, unknown>;
    } catch {
      serverRaw = {};
    }
  }

  await db.withTransactionAsync(async () => {
    if (mutation.entityType === 'order' && Object.keys(serverRaw).length > 0) {
      const mapped: OrderRecord = mapServerOrder(serverRaw, storeId);
      await markOrderSyncState(db, storeId, Number(mutation.entityId), 'synced', mapped);
    } else if (mutation.entityType === 'product' && Object.keys(serverRaw).length > 0) {
      const mapped: ProductRecord = mapServerProduct(serverRaw, storeId);
      await markProductSyncState(db, storeId, Number(mutation.entityId), 'synced', mapped);
    }
    await removeOutboxItem(db, storeId, mutation.id);
  });
}

/**
 * 409 Conflict Resolution Option B: Rebase onto server version/updated_at & re-enqueue with a fresh UUIDv4 X-Idempotency-Key.
 */
export async function resolveConflictKeepMine(
  db: SQLiteExecutor,
  storeId: string,
  mutation: OutboxMutation
): Promise<void> {
  let serverRaw: Record<string, unknown> = {};
  if (mutation.conflictServerRecord) {
    try {
      serverRaw = JSON.parse(mutation.conflictServerRecord) as Record<string, unknown>;
    } catch {
      serverRaw = {};
    }
  }

  const serverUpdatedAt =
    typeof serverRaw.updated_at === 'string' ? serverRaw.updated_at : nowIsoUtc();
  const serverVersion =
    typeof serverRaw.version === 'number' ? serverRaw.version : mutation.baseVersion ?? 1;

  const payload = JSON.parse(mutation.payload) as Record<string, unknown>;
  payload.client_updated_at = serverUpdatedAt;

  await db.withTransactionAsync(async () => {
    await resetMutationWithNewIdempotencyKey(
      db,
      storeId,
      mutation.id,
      serverUpdatedAt,
      serverVersion,
      JSON.stringify(payload)
    );
    if (mutation.entityType === 'order') {
      await markOrderSyncState(db, storeId, Number(mutation.entityId), 'pending');
    } else if (mutation.entityType === 'product') {
      await markProductSyncState(db, storeId, Number(mutation.entityId), 'pending');
    }
  });
}

export interface DeltaSyncResult {
  ordersSynced: number;
  productsSynced: number;
  customersSynced: number;
}

interface SyncCursorRow {
  last_synced_at: string;
  cursor: string | null;
}

interface DeltaEndpointResponse {
  data: Record<string, unknown>[];
  deleted_ids?: number[];
  next_cursor?: string | null;
  has_more?: boolean;
  server_timestamp?: string;
}

export async function getLastSyncTimestamp(
  db: SQLiteExecutor,
  storeId: string,
  entityType: 'orders' | 'products' | 'customers' | 'abandoned'
): Promise<string | null> {
  const row = await db.getFirstAsync<SyncCursorRow>(
    `SELECT last_synced_at, cursor FROM sync_cursors WHERE store_id = ? AND entity_type = ?`,
    storeId,
    entityType
  );
  return row?.last_synced_at ?? null;
}

/**
 * Incremental delta sync using updated_after + cursor pagination + deleted_ids tombstones.
 */
export async function runDeltaSyncForStore(
  db: SQLiteExecutor,
  profile: StoreProfile,
  signal?: AbortSignal
): Promise<DeltaSyncResult> {
  const ordersSynced = await pullEntityDeltas(db, profile, 'orders', signal);
  const productsSynced = await pullEntityDeltas(db, profile, 'products', signal);
  const customersSynced = await pullEntityDeltas(db, profile, 'customers', signal);

  // Best-effort pull of abandoned checkouts if backend route is mounted
  try {
    const res = await apiClient.request<{ checkouts?: { data?: Record<string, unknown>[] }; data?: Record<string, unknown>[] }>({
      method: 'GET',
      url: '/api/v1/mobile/abandoned-checkouts',
      signal,
      tenantId: profile.tenantId,
      baseUrlOverride: profile.baseUrl,
      serverStoreIdOverride: profile.serverStoreId,
    } as TenantScopedRequestConfig);
    const list = res.data?.checkouts?.data ?? res.data?.data ?? [];
    if (Array.isArray(list) && list.length > 0) {
      await upsertAbandonedCheckouts(
        db,
        profile.tenantId,
        list.map((r) => mapServerAbandonedCheckout(r, profile.tenantId))
      );
    }
  } catch {
    // Optional endpoint; ignore 404 gracefully
  }

  return { ordersSynced, productsSynced, customersSynced };
}

async function pullEntityDeltas(
  db: SQLiteExecutor,
  profile: StoreProfile,
  entityType: 'orders' | 'products' | 'customers',
  signal?: AbortSignal
): Promise<number> {
  const cursorRow = await db.getFirstAsync<SyncCursorRow>(
    `SELECT last_synced_at, cursor FROM sync_cursors WHERE store_id = ? AND entity_type = ?`,
    profile.tenantId,
    entityType
  );

  const updatedAfter = cursorRow?.last_synced_at ?? '';
  let cursor = cursorRow?.cursor ?? null;
  let totalSynced = 0;
  let hasMore = true;
  let pageGuard = 0;

  while (hasMore && pageGuard < 50) {
    if (signal?.aborted) break;
    pageGuard++;

    const params: Record<string, string | number> = {
      store_id: profile.serverStoreId,
      limit: 100,
    };
    if (updatedAfter) params.updated_after = updatedAfter;
    if (cursor) params.cursor = cursor;

    const { data } = await apiClient.request<DeltaEndpointResponse>({
      method: 'GET',
      url: `/api/v1/mobile/${entityType}`,
      params,
      signal,
      tenantId: profile.tenantId,
      baseUrlOverride: profile.baseUrl,
      serverStoreIdOverride: profile.serverStoreId,
    } as TenantScopedRequestConfig);

    const rows = Array.isArray(data.data) ? data.data : [];
    const deletedIds = Array.isArray(data.deleted_ids) ? data.deleted_ids : [];
    hasMore = Boolean(data.has_more && data.next_cursor);
    cursor = data.next_cursor ?? null;
    const serverTs = data.server_timestamp || nowIsoUtc();

    if (entityType === 'orders') {
      await upsertOrdersFromServer(
        db,
        profile.tenantId,
        rows.map((r) => mapServerOrder(r, profile.tenantId)),
        deletedIds
      );
    } else if (entityType === 'products') {
      await upsertProductsFromServer(
        db,
        profile.tenantId,
        rows.map((r) => mapServerProduct(r, profile.tenantId)),
        deletedIds
      );
    } else if (entityType === 'customers') {
      await db.withTransactionAsync(async () => {
        for (const r of rows) {
          await db.runAsync(
            `INSERT INTO customers (
              store_id, id, name, email, phone, city, address, orders_count, total_spent, updated_at, deleted_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
            ON CONFLICT(store_id, id) DO UPDATE SET
              name = excluded.name,
              email = excluded.email,
              phone = excluded.phone,
              city = excluded.city,
              address = excluded.address,
              orders_count = excluded.orders_count,
              total_spent = excluded.total_spent,
              updated_at = excluded.updated_at,
              deleted_at = NULL`,
            profile.tenantId,
            Number(r.id),
            String(r.name ?? 'Customer'),
            (r.email as string) ?? null,
            (r.phone as string) ?? null,
            (r.city as string) ?? null,
            (r.address as string) ?? null,
            Number(r.orders_count ?? 0),
            Number(r.total_spent ?? 0),
            String(r.updated_at ?? serverTs)
          );
        }
        for (const delId of deletedIds) {
          await db.runAsync(
            `UPDATE customers SET deleted_at = ? WHERE store_id = ? AND id = ?`,
            serverTs,
            profile.tenantId,
            delId
          );
        }
      });
    }

    totalSynced += rows.length;

    // Advance sync cursor ONLY after SQLite transaction succeeded
    await db.runAsync(
      `INSERT INTO sync_cursors (store_id, entity_type, last_synced_at, cursor, last_sync_status)
       VALUES (?, ?, ?, ?, 'idle')
       ON CONFLICT(store_id, entity_type) DO UPDATE SET
         last_synced_at = CASE WHEN excluded.cursor IS NULL THEN excluded.last_synced_at ELSE sync_cursors.last_synced_at END,
         cursor = excluded.cursor,
         last_sync_status = 'idle'`,
      profile.tenantId,
      entityType,
      hasMore ? updatedAfter || serverTs : serverTs,
      hasMore ? cursor : null
    );
  }

  return totalSynced;
}
