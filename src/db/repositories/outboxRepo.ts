import { SQLiteExecutor } from '@/db/schema';
import { OutboxMutation, OutboxStatus } from '@/types/domain';
import { nowIsoUtc } from '@/utils/bd-format';
import { generateUUIDv4 } from '@/utils/uuid';

interface OutboxRow {
  id: string;
  store_id: string;
  entity_type: OutboxMutation['entityType'];
  entity_id: string;
  operation: OutboxMutation['operation'];
  endpoint: string;
  method: OutboxMutation['method'];
  payload: string;
  idempotency_key: string;
  base_updated_at: string | null;
  base_version: number | null;
  status: OutboxStatus;
  retry_count: number;
  next_retry_at: string | null;
  created_at: string;
  last_error: string | null;
  conflict_server_record: string | null;
}

function mapRow(r: OutboxRow): OutboxMutation {
  return {
    id: r.id,
    storeId: r.store_id,
    entityType: r.entity_type,
    entityId: r.entity_id,
    operation: r.operation,
    endpoint: r.endpoint,
    method: r.method,
    payload: r.payload,
    idempotencyKey: r.idempotency_key,
    baseUpdatedAt: r.base_updated_at,
    baseVersion: r.base_version,
    status: r.status,
    retryCount: r.retry_count,
    nextRetryAt: r.next_retry_at,
    createdAt: r.created_at,
    lastError: r.last_error,
    conflictServerRecord: r.conflict_server_record,
  };
}

export interface EnqueueOutboxInput {
  storeId: string;
  entityType: OutboxMutation['entityType'];
  entityId: string;
  operation: OutboxMutation['operation'];
  endpoint: string;
  method: OutboxMutation['method'];
  payload: Record<string, unknown>;
  baseUpdatedAt?: string | null;
  baseVersion?: number | null;
  idempotencyKey?: string;
}

export async function insertOutboxMutation(
  db: SQLiteExecutor,
  input: EnqueueOutboxInput
): Promise<OutboxMutation> {
  const id = generateUUIDv4();
  const idempotencyKey = input.idempotencyKey ?? generateUUIDv4();
  const createdAt = nowIsoUtc();
  const serializedPayload = JSON.stringify(input.payload);

  await db.runAsync(
    `INSERT INTO mutation_outbox (
      id, store_id, entity_type, entity_id, operation, endpoint, method,
      payload, idempotency_key, base_updated_at, base_version, status,
      retry_count, next_retry_at, created_at, last_error, conflict_server_record
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, NULL, ?, NULL, NULL)`,
    id,
    input.storeId,
    input.entityType,
    input.entityId,
    input.operation,
    input.endpoint,
    input.method,
    serializedPayload,
    idempotencyKey,
    input.baseUpdatedAt ?? null,
    input.baseVersion ?? null,
    createdAt
  );

  return {
    id,
    storeId: input.storeId,
    entityType: input.entityType,
    entityId: input.entityId,
    operation: input.operation,
    endpoint: input.endpoint,
    method: input.method,
    payload: serializedPayload,
    idempotencyKey,
    baseUpdatedAt: input.baseUpdatedAt ?? null,
    baseVersion: input.baseVersion ?? null,
    status: 'pending',
    retryCount: 0,
    nextRetryAt: null,
    createdAt,
    lastError: null,
    conflictServerRecord: null,
  };
}

export async function listOutboxByStore(
  db: SQLiteExecutor,
  storeId: string
): Promise<OutboxMutation[]> {
  const rows = await db.getAllAsync<OutboxRow>(
    `SELECT * FROM mutation_outbox
     WHERE store_id = ?
     ORDER BY created_at ASC, rowid ASC`,
    storeId
  );
  return rows.map(mapRow);
}

export async function getOutboxCounts(
  db: SQLiteExecutor,
  storeId: string
): Promise<{ pending: number; failed: number; conflict: number; total: number }> {
  const rows = await db.getAllAsync<{ status: OutboxStatus; cnt: number }>(
    `SELECT status, COUNT(*) as cnt
     FROM mutation_outbox
     WHERE store_id = ?
     GROUP BY status`,
    storeId
  );
  let pending = 0;
  let failed = 0;
  let conflict = 0;
  for (const row of rows) {
    if (row.status === 'pending' || row.status === 'in_flight') pending += row.cnt;
    else if (row.status === 'failed') failed += row.cnt;
    else if (row.status === 'conflict') conflict += row.cnt;
  }
  return { pending, failed, conflict, total: pending + failed + conflict };
}

/**
 * Returns eligible pending items in strict FIFO order while skipping items whose
 * entity already has an earlier conflict or in_flight item.
 */
export async function getEligiblePendingOutbox(
  db: SQLiteExecutor,
  storeId: string,
  nowIso: string
): Promise<OutboxMutation[]> {
  const allRows = await db.getAllAsync<OutboxRow>(
    `SELECT * FROM mutation_outbox
     WHERE store_id = ?
     ORDER BY created_at ASC, rowid ASC`,
    storeId
  );

  const blockedEntities = new Set<string>();
  const eligible: OutboxMutation[] = [];

  for (const row of allRows) {
    const entityKey = `${row.entity_type}:${row.entity_id}`;
    if (row.status === 'conflict' || row.status === 'in_flight') {
      blockedEntities.add(entityKey);
      continue;
    }
    if (row.status !== 'pending') {
      continue;
    }
    if (blockedEntities.has(entityKey)) {
      continue;
    }
    if (row.next_retry_at && row.next_retry_at > nowIso) {
      // Head-of-line entity wait: keep later mutations for this entity ordered behind it
      blockedEntities.add(entityKey);
      continue;
    }
    eligible.push(mapRow(row));
  }

  return eligible;
}

export async function markOutboxInFlight(
  db: SQLiteExecutor,
  storeId: string,
  id: string
): Promise<void> {
  await db.runAsync(
    `UPDATE mutation_outbox
     SET status = 'in_flight'
     WHERE store_id = ? AND id = ? AND status = 'pending'`,
    storeId,
    id
  );
}

export async function removeOutboxItem(
  db: SQLiteExecutor,
  storeId: string,
  id: string
): Promise<void> {
  await db.runAsync(
    `DELETE FROM mutation_outbox WHERE store_id = ? AND id = ?`,
    storeId,
    id
  );
}

export async function scheduleOutboxRetry(
  db: SQLiteExecutor,
  storeId: string,
  id: string,
  retryCount: number,
  nextRetryAt: string,
  errorMsg: string
): Promise<void> {
  await db.runAsync(
    `UPDATE mutation_outbox
     SET status = 'pending', retry_count = ?, next_retry_at = ?, last_error = ?
     WHERE store_id = ? AND id = ?`,
    retryCount,
    nextRetryAt,
    errorMsg,
    storeId,
    id
  );
}

export async function markOutboxFailed(
  db: SQLiteExecutor,
  storeId: string,
  id: string,
  errorMsg: string
): Promise<void> {
  await db.runAsync(
    `UPDATE mutation_outbox
     SET status = 'failed', last_error = ?, next_retry_at = NULL
     WHERE store_id = ? AND id = ?`,
    errorMsg,
    storeId,
    id
  );
}

export async function markOutboxConflict(
  db: SQLiteExecutor,
  storeId: string,
  id: string,
  errorMsg: string,
  serverRecordJson: string
): Promise<void> {
  await db.runAsync(
    `UPDATE mutation_outbox
     SET status = 'conflict', last_error = ?, conflict_server_record = ?
     WHERE store_id = ? AND id = ?`,
    errorMsg,
    serverRecordJson,
    storeId,
    id
  );
}

export async function retryOutboxItemManually(
  db: SQLiteExecutor,
  storeId: string,
  id: string
): Promise<void> {
  await db.runAsync(
    `UPDATE mutation_outbox
     SET status = 'pending', retry_count = 0, next_retry_at = NULL, last_error = NULL
     WHERE store_id = ? AND id = ? AND status IN ('failed', 'pending')`,
    storeId,
    id
  );
}

export async function resetMutationWithNewIdempotencyKey(
  db: SQLiteExecutor,
  storeId: string,
  id: string,
  newBaseUpdatedAt: string | null,
  newBaseVersion: number | null,
  updatedPayloadJson: string
): Promise<void> {
  const freshKey = generateUUIDv4();
  await db.runAsync(
    `UPDATE mutation_outbox
     SET status = 'pending',
         idempotency_key = ?,
         base_updated_at = ?,
         base_version = ?,
         payload = ?,
         retry_count = 0,
         next_retry_at = NULL,
         last_error = NULL,
         conflict_server_record = NULL
     WHERE store_id = ? AND id = ?`,
    freshKey,
    newBaseUpdatedAt,
    newBaseVersion,
    updatedPayloadJson,
    storeId,
    id
  );
}
