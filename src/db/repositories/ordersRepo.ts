import { SQLiteExecutor } from '@/db/schema';
import {
  FraudCheckResult,
  OrderItem,
  OrderRecord,
  OrderStatus,
  OutboxMutation,
  SyncState,
} from '@/types/domain';
import { nowIsoUtc } from '@/utils/bd-format';
import { insertOutboxMutation } from './outboxRepo';

interface OrderRow {
  store_id: string;
  id: number;
  server_store_id: number;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string | null;
  city: string | null;
  postal_code: string | null;
  shipping_address: string;
  shipping_zone: string | null;
  delivery_note: string | null;
  status: OrderStatus;
  payment_method: string;
  payment_status: string;
  payment_sender_number: string | null;
  payment_txn_id: string | null;
  coupon_code: string | null;
  subtotal: number;
  discount_amount: number;
  shipping_cost: number;
  tax_amount: number;
  total: number;
  courier_provider: string | null;
  courier_consignment_id: string | null;
  courier_tracking_code: string | null;
  courier_status: string | null;
  admin_note: string | null;
  fraud_check_json: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  sync_state: SyncState;
}

interface OrderItemRow {
  store_id: string;
  id: number;
  order_id: number;
  product_id: number | null;
  variant_id: number | null;
  product_name: string;
  variant_label: string | null;
  image_url: string | null;
  quantity: number;
  unit_price: number;
  line_total: number;
  is_digital: number;
}

function mapOrder(row: OrderRow, items?: OrderItem[]): OrderRecord {
  let fraudCheck: FraudCheckResult | null = null;
  if (row.fraud_check_json) {
    try {
      fraudCheck = JSON.parse(row.fraud_check_json) as FraudCheckResult;
    } catch {
      fraudCheck = null;
    }
  }
  return {
    id: row.id,
    storeId: row.store_id,
    serverStoreId: row.server_store_id,
    orderNumber: row.order_number,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerEmail: row.customer_email,
    city: row.city,
    postalCode: row.postal_code,
    shippingAddress: row.shipping_address,
    shippingZone: row.shipping_zone,
    deliveryNote: row.delivery_note,
    status: row.status,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    paymentSenderNumber: row.payment_sender_number,
    paymentTxnId: row.payment_txn_id,
    couponCode: row.coupon_code,
    subtotal: row.subtotal,
    discountAmount: row.discount_amount,
    shippingCost: row.shipping_cost,
    taxAmount: row.tax_amount,
    total: row.total,
    courierProvider: row.courier_provider,
    courierConsignmentId: row.courier_consignment_id,
    courierTrackingCode: row.courier_tracking_code,
    courierStatus: row.courier_status,
    adminNote: row.admin_note,
    fraudCheck,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    syncState: row.sync_state,
    items,
  };
}

function mapOrderItem(row: OrderItemRow): OrderItem {
  return {
    id: row.id,
    storeId: row.store_id,
    orderId: row.order_id,
    productId: row.product_id,
    variantId: row.variant_id,
    productName: row.product_name,
    variantLabel: row.variant_label,
    imageUrl: row.image_url,
    quantity: row.quantity,
    unitPrice: row.unit_price,
    lineTotal: row.line_total,
    isDigital: row.is_digital === 1,
  };
}

export async function queryOrdersByStore(
  db: SQLiteExecutor,
  storeId: string,
  options: {
    status?: string;
    search?: string;
    customer?: string;
    product?: string;
    channel?: string;
    dateRange?: 'all' | 'today' | '7d' | '30d' | 'custom';
    fromDate?: string;
    toDate?: string;
    limit?: number;
    offset?: number;
  } = {}
): Promise<OrderRecord[]> {
  const conditions: string[] = ['store_id = ?', 'deleted_at IS NULL'];
  const params: unknown[] = [storeId];

  if (options.status && options.status !== 'all') {
    if (options.status === 'cancelled_returned') {
      conditions.push("status IN ('cancelled', 'returned', 'fake')");
    } else {
      conditions.push('status = ?');
      params.push(options.status);
    }
  }

  if (options.search && options.search.trim() !== '') {
    const term = `%${options.search.trim()}%`;
    conditions.push(
      '(order_number LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ? OR courier_tracking_code LIKE ?)'
    );
    params.push(term, term, term, term);
  }

  if (options.customer && options.customer.trim() !== '') {
    const cTerm = `%${options.customer.trim()}%`;
    conditions.push('(customer_name LIKE ? OR customer_phone LIKE ? OR customer_email LIKE ?)');
    params.push(cTerm, cTerm, cTerm);
  }

  if (options.product && options.product.trim() !== '') {
    const pTerm = `%${options.product.trim().toLowerCase()}%`;
    conditions.push(
      `EXISTS (SELECT 1 FROM order_items oi WHERE oi.store_id = orders.store_id AND oi.order_id = orders.id AND LOWER(oi.product_name) LIKE ?)`
    );
    params.push(pTerm);
  }

  if (options.channel && options.channel !== 'all') {
    const ch = options.channel.toLowerCase();
    if (ch === 'manual') {
      conditions.push("(order_number LIKE 'MAN-%' OR order_number LIKE 'API-%')");
    } else if (ch === 'storefront') {
      conditions.push("(order_number NOT LIKE 'MAN-%' AND order_number NOT LIKE 'API-%')");
    } else {
      const chLike = `%${ch}%`;
      conditions.push('(LOWER(COALESCE(admin_note, \'\')) LIKE ? OR LOWER(COALESCE(payment_method, \'\')) LIKE ? OR LOWER(COALESCE(fraud_check_json, \'\')) LIKE ?)');
      params.push(chLike, chLike, chLike);
    }
  }

  if (options.dateRange && options.dateRange !== 'all') {
    const now = new Date();
    if (options.dateRange === 'today') {
      const todayIso = now.toISOString().slice(0, 10);
      conditions.push('created_at >= ?');
      params.push(`${todayIso}T00:00:00`);
    } else if (options.dateRange === '7d') {
      const d = new Date(now.getTime() - 7 * 86400000).toISOString();
      conditions.push('created_at >= ?');
      params.push(d);
    } else if (options.dateRange === '30d') {
      const d = new Date(now.getTime() - 30 * 86400000).toISOString();
      conditions.push('created_at >= ?');
      params.push(d);
    } else if (options.dateRange === 'custom') {
      if (options.fromDate && options.fromDate.trim()) {
        conditions.push('created_at >= ?');
        params.push(`${options.fromDate.trim()}T00:00:00`);
      }
      if (options.toDate && options.toDate.trim()) {
        conditions.push('created_at <= ?');
        params.push(`${options.toDate.trim()}T23:59:59`);
      }
    }
  }

  const limit = options.limit ?? 200;
  const offset = options.offset ?? 0;
  params.push(limit, offset);

  const rows = await db.getAllAsync<OrderRow>(
    `SELECT * FROM orders
     WHERE ${conditions.join(' AND ')}
     ORDER BY created_at DESC, id DESC
     LIMIT ? OFFSET ?`,
    ...params
  );

  return rows.map((r) => mapOrder(r));
}

export async function getOrderCountsByStatus(
  db: SQLiteExecutor,
  storeId: string
): Promise<Record<string, number>> {
  const rows = await db.getAllAsync<{ status: string; cnt: number }>(
    `SELECT status, COUNT(*) as cnt
     FROM orders
     WHERE store_id = ? AND deleted_at IS NULL
     GROUP BY status`,
    storeId
  );

  const counts: Record<string, number> = {
    all: 0,
    pending: 0,
    confirmed: 0,
    processing: 0,
    shipped: 0,
    delivered: 0,
    completed: 0,
    cancelled: 0,
    returned: 0,
    fake: 0,
  };

  for (const row of rows) {
    counts[row.status] = row.cnt;
    counts.all += row.cnt;
  }
  return counts;
}

export async function getOrderById(
  db: SQLiteExecutor,
  storeId: string,
  orderId: number
): Promise<OrderRecord | null> {
  const row = await db.getFirstAsync<OrderRow>(
    `SELECT * FROM orders WHERE store_id = ? AND id = ? AND deleted_at IS NULL`,
    storeId,
    orderId
  );
  if (!row) return null;

  const itemRows = await db.getAllAsync<OrderItemRow>(
    `SELECT * FROM order_items WHERE store_id = ? AND order_id = ? ORDER BY id ASC`,
    storeId,
    orderId
  );
  return mapOrder(row, itemRows.map(mapOrderItem));
}

export async function upsertOrdersFromServer(
  db: SQLiteExecutor,
  storeId: string,
  records: OrderRecord[],
  deletedIds: number[]
): Promise<void> {
  if (records.length === 0 && deletedIds.length === 0) return;

  await db.withTransactionAsync(async () => {
    for (const rec of records) {
      const existing = await db.getFirstAsync<{ sync_state: SyncState }>(
        `SELECT sync_state FROM orders WHERE store_id = ? AND id = ?`,
        storeId,
        rec.id
      );

      // Protect un-synced offline edits from silent clobbering
      if (existing && (existing.sync_state === 'pending' || existing.sync_state === 'conflict')) {
        continue;
      }

      await db.runAsync(
        `INSERT INTO orders (
          store_id, id, server_store_id, order_number, customer_name, customer_phone,
          customer_email, city, postal_code, shipping_address, shipping_zone, delivery_note,
          status, payment_method, payment_status, payment_sender_number, payment_txn_id,
          coupon_code, subtotal, discount_amount, shipping_cost, tax_amount, total,
          courier_provider, courier_consignment_id, courier_tracking_code, courier_status,
          admin_note, fraud_check_json, version, created_at, updated_at, deleted_at, sync_state
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced')
        ON CONFLICT(store_id, id) DO UPDATE SET
          server_store_id = excluded.server_store_id,
          order_number = excluded.order_number,
          customer_name = excluded.customer_name,
          customer_phone = excluded.customer_phone,
          customer_email = excluded.customer_email,
          city = excluded.city,
          postal_code = excluded.postal_code,
          shipping_address = excluded.shipping_address,
          shipping_zone = excluded.shipping_zone,
          delivery_note = excluded.delivery_note,
          status = excluded.status,
          payment_method = excluded.payment_method,
          payment_status = excluded.payment_status,
          payment_sender_number = excluded.payment_sender_number,
          payment_txn_id = excluded.payment_txn_id,
          coupon_code = excluded.coupon_code,
          subtotal = excluded.subtotal,
          discount_amount = excluded.discount_amount,
          shipping_cost = excluded.shipping_cost,
          tax_amount = excluded.tax_amount,
          total = excluded.total,
          courier_provider = excluded.courier_provider,
          courier_consignment_id = excluded.courier_consignment_id,
          courier_tracking_code = excluded.courier_tracking_code,
          courier_status = excluded.courier_status,
          admin_note = excluded.admin_note,
          version = excluded.version,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at,
          sync_state = 'synced'`,
        storeId,
        rec.id,
        rec.serverStoreId,
        rec.orderNumber,
        rec.customerName,
        rec.customerPhone,
        rec.customerEmail ?? null,
        rec.city ?? null,
        rec.postalCode ?? null,
        rec.shippingAddress,
        rec.shippingZone ?? null,
        rec.deliveryNote ?? null,
        rec.status,
        rec.paymentMethod,
        rec.paymentStatus,
        rec.paymentSenderNumber ?? null,
        rec.paymentTxnId ?? null,
        rec.couponCode ?? null,
        rec.subtotal,
        rec.discountAmount,
        rec.shippingCost,
        rec.taxAmount,
        rec.total,
        rec.courierProvider ?? null,
        rec.courierConsignmentId ?? null,
        rec.courierTrackingCode ?? null,
        rec.courierStatus ?? null,
        rec.adminNote ?? null,
        rec.fraudCheck ? JSON.stringify(rec.fraudCheck) : null,
        rec.version,
        rec.createdAt,
        rec.updatedAt,
        rec.deletedAt ?? null
      );

      if (rec.items && rec.items.length > 0) {
        await db.runAsync(
          `DELETE FROM order_items WHERE store_id = ? AND order_id = ?`,
          storeId,
          rec.id
        );
        for (const item of rec.items) {
          await db.runAsync(
            `INSERT INTO order_items (
              store_id, id, order_id, product_id, variant_id, product_name,
              variant_label, image_url, quantity, unit_price, line_total, is_digital
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            storeId,
            item.id,
            rec.id,
            item.productId ?? null,
            item.variantId ?? null,
            item.productName,
            item.variantLabel ?? null,
            item.imageUrl ?? null,
            item.quantity,
            item.unitPrice,
            item.lineTotal,
            item.isDigital ? 1 : 0
          );
        }
      }
    }

    const deletedNow = nowIsoUtc();
    for (const delId of deletedIds) {
      await db.runAsync(
        `UPDATE orders SET deleted_at = ?, sync_state = 'synced' WHERE store_id = ? AND id = ?`,
        deletedNow,
        storeId,
        delId
      );
    }
  });
}

export async function updateOrderOptimistic(
  db: SQLiteExecutor,
  storeId: string,
  orderId: number,
  changes: { status?: OrderStatus; adminNote?: string }
): Promise<OutboxMutation> {
  let createdMutation: OutboxMutation | null = null;

  await db.withTransactionAsync(async () => {
    const current = await db.getFirstAsync<OrderRow>(
      `SELECT * FROM orders WHERE store_id = ? AND id = ? AND deleted_at IS NULL`,
      storeId,
      orderId
    );
    if (!current) {
      throw new Error(`Order ${orderId} not found in store ${storeId}`);
    }

    const nextStatus = changes.status ?? current.status;
    const nextNote = changes.adminNote !== undefined ? changes.adminNote : current.admin_note;

    await db.runAsync(
      `UPDATE orders
       SET status = ?, admin_note = ?, sync_state = 'pending'
       WHERE store_id = ? AND id = ?`,
      nextStatus,
      nextNote,
      storeId,
      orderId
    );

    const payload: Record<string, unknown> = {
      client_updated_at: current.updated_at,
    };
    if (changes.status !== undefined) payload.status = changes.status;
    if (changes.adminNote !== undefined) payload.admin_note = changes.adminNote;

    createdMutation = await insertOutboxMutation(db, {
      storeId,
      entityType: 'order',
      entityId: String(orderId),
      operation: 'UPDATE',
      endpoint: `/api/v1/mobile/orders/${orderId}`,
      method: 'PATCH',
      payload,
      baseUpdatedAt: current.updated_at,
      baseVersion: current.version,
    });
  });

  if (!createdMutation) {
    throw new Error('Failed to enqueue order mutation');
  }
  return createdMutation;
}

export async function saveOrderFraudCheck(
  db: SQLiteExecutor,
  storeId: string,
  orderId: number,
  fraudCheck: FraudCheckResult
): Promise<void> {
  await db.runAsync(
    `UPDATE orders SET fraud_check_json = ? WHERE store_id = ? AND id = ?`,
    JSON.stringify(fraudCheck),
    storeId,
    orderId
  );
}

export async function saveOrderCourierDispatch(
  db: SQLiteExecutor,
  storeId: string,
  orderId: number,
  courier: {
    provider: string;
    consignmentId: string;
    trackingCode: string;
    courierStatus: string;
  }
): Promise<void> {
  await db.runAsync(
    `UPDATE orders
     SET courier_provider = ?,
         courier_consignment_id = ?,
         courier_tracking_code = ?,
         courier_status = ?,
         status = 'shipped',
         sync_state = 'synced'
     WHERE store_id = ? AND id = ?`,
    courier.provider,
    courier.consignmentId,
    courier.trackingCode,
    courier.courierStatus,
    storeId,
    orderId
  );
}

export async function markOrderSyncState(
  db: SQLiteExecutor,
  storeId: string,
  orderId: number,
  syncState: SyncState,
  serverRecord?: OrderRecord
): Promise<void> {
  if (serverRecord) {
    await db.runAsync(
      `UPDATE orders
       SET status = ?, admin_note = ?, courier_provider = ?, courier_consignment_id = ?,
           courier_tracking_code = ?, courier_status = ?, version = ?, updated_at = ?, sync_state = ?
       WHERE store_id = ? AND id = ?`,
      serverRecord.status,
      serverRecord.adminNote ?? null,
      serverRecord.courierProvider ?? null,
      serverRecord.courierConsignmentId ?? null,
      serverRecord.courierTrackingCode ?? null,
      serverRecord.courierStatus ?? null,
      serverRecord.version,
      serverRecord.updatedAt,
      syncState,
      storeId,
      orderId
    );
    return;
  }

  await db.runAsync(
    `UPDATE orders SET sync_state = ? WHERE store_id = ? AND id = ?`,
    syncState,
    storeId,
    orderId
  );
}
