import { SQLiteExecutor } from '@/db/schema';
import {
  AbandonedCheckoutRecord,
  AnalyticsPeriod,
  AnalyticsSummary,
} from '@/types/domain';

export async function computeStoreAnalytics(
  db: SQLiteExecutor,
  storeId: string,
  period: AnalyticsPeriod,
  customRange?: { fromIso?: string; toIso?: string }
): Promise<AnalyticsSummary> {
  const now = new Date();
  let startIso = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  let endIso = new Date(now.getTime() + 86400000).toISOString();

  if (period === '7d') {
    startIso = new Date(now.getTime() - 7 * 86400000).toISOString();
  } else if (period === '30d') {
    startIso = new Date(now.getTime() - 30 * 86400000).toISOString();
  } else if (period === 'custom' && customRange?.fromIso) {
    startIso = customRange.fromIso;
    if (customRange.toIso) endIso = customRange.toIso;
  }

  const orderRows = await db.getAllAsync<{
    status: string;
    payment_method: string;
    total: number;
    created_at: string;
  }>(
    `SELECT status, payment_method, total, created_at
     FROM orders
     WHERE store_id = ? AND deleted_at IS NULL AND created_at >= ? AND created_at <= ?`,
    storeId,
    startIso,
    endIso
  );

  let netSales = 0;
  let pendingOrders = 0;
  let pendingCourier = 0;
  let deliveredOrders = 0;
  let returnedOrCancelled = 0;
  let codCount = 0;

  const bucketMap = new Map<string, { sales: number; orders: number }>();

  for (const row of orderRows) {
    const isCancelledOrReturn =
      row.status === 'cancelled' || row.status === 'returned' || row.status === 'fake';
    if (!isCancelledOrReturn) {
      netSales += row.total || 0;
    }
    if (row.status === 'pending') pendingOrders++;
    if (row.status === 'confirmed' || row.status === 'processing') pendingCourier++;
    if (row.status === 'delivered' || row.status === 'completed') deliveredOrders++;
    if (isCancelledOrReturn) returnedOrCancelled++;
    if (String(row.payment_method).toLowerCase() === 'cod') codCount++;

    const dayKey = row.created_at.slice(5, 10); // MM-DD
    const prev = bucketMap.get(dayKey) ?? { sales: 0, orders: 0 };
    bucketMap.set(dayKey, {
      sales: prev.sales + (isCancelledOrReturn ? 0 : row.total || 0),
      orders: prev.orders + 1,
    });
  }

  const totalOrders = orderRows.length;
  const returnRatePercent =
    totalOrders > 0 ? Number(((returnedOrCancelled / totalOrders) * 100).toFixed(1)) : 0;
  const codSharePercent =
    totalOrders > 0 ? Number(((codCount / totalOrders) * 100).toFixed(1)) : 0;

  const dailySeries = Array.from(bucketMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-7)
    .map(([label, val]) => ({ label, sales: val.sales, orders: val.orders }));

  const topSkuRows = await db.getAllAsync<{
    id: number;
    name: string;
    sku: string | null;
    stock: number;
    price: number;
    sales_count: number;
  }>(
    `SELECT id, name, sku, stock, price, sales_count
     FROM products
     WHERE store_id = ? AND deleted_at IS NULL
     ORDER BY sales_count DESC, stock ASC
     LIMIT 5`,
    storeId
  );

  const topSkus = topSkuRows.map((p) => ({
    id: p.id,
    name: p.name,
    sku: p.sku || `SKU-${p.id}`,
    stock: p.stock,
    unitsSold: p.sales_count,
    revenue: p.price * p.sales_count,
  }));

  return {
    period,
    netSales,
    totalOrders,
    pendingOrders,
    pendingCourier,
    deliveredOrders,
    returnedOrCancelled,
    returnRatePercent,
    codSharePercent,
    dailySeries,
    topSkus,
  };
}

export async function queryAbandonedCheckouts(
  db: SQLiteExecutor,
  storeId: string
): Promise<AbandonedCheckoutRecord[]> {
  const rows = await db.getAllAsync<{
    id: number;
    store_id: string;
    session_id: string;
    customer_name: string | null;
    customer_phone: string | null;
    customer_email: string | null;
    shipping_address: string | null;
    cart_items_json: string;
    cart_total: number;
    admin_note: string | null;
    is_recovered: number;
    last_active_at: string;
    updated_at: string;
  }>(
    `SELECT * FROM abandoned_checkouts
     WHERE store_id = ? AND deleted_at IS NULL
     ORDER BY last_active_at DESC
     LIMIT 100`,
    storeId
  );

  return rows.map((r) => {
    let items = [];
    try {
      items = JSON.parse(r.cart_items_json);
    } catch {
      items = [];
    }
    return {
      id: r.id,
      storeId: r.store_id,
      sessionId: r.session_id,
      customerName: r.customer_name,
      customerPhone: r.customer_phone,
      customerEmail: r.customer_email,
      shippingAddress: r.shipping_address,
      items: Array.isArray(items) ? items : [],
      cartTotal: r.cart_total,
      adminNote: r.admin_note,
      isRecovered: r.is_recovered === 1,
      lastActiveAt: r.last_active_at,
      updatedAt: r.updated_at,
    };
  });
}

export async function upsertAbandonedCheckouts(
  db: SQLiteExecutor,
  storeId: string,
  records: AbandonedCheckoutRecord[]
): Promise<void> {
  if (records.length === 0) return;
  await db.withTransactionAsync(async () => {
    for (const rec of records) {
      await db.runAsync(
        `INSERT INTO abandoned_checkouts (
          store_id, id, session_id, customer_name, customer_phone, customer_email,
          shipping_address, cart_items_json, cart_total, admin_note, is_recovered,
          last_active_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
        ON CONFLICT(store_id, id) DO UPDATE SET
          customer_name = excluded.customer_name,
          customer_phone = excluded.customer_phone,
          customer_email = excluded.customer_email,
          shipping_address = excluded.shipping_address,
          cart_items_json = excluded.cart_items_json,
          cart_total = excluded.cart_total,
          admin_note = excluded.admin_note,
          is_recovered = excluded.is_recovered,
          last_active_at = excluded.last_active_at,
          updated_at = excluded.updated_at`,
        storeId,
        rec.id,
        rec.sessionId,
        rec.customerName ?? null,
        rec.customerPhone ?? null,
        rec.customerEmail ?? null,
        rec.shippingAddress ?? null,
        JSON.stringify(rec.items ?? []),
        rec.cartTotal,
        rec.adminNote ?? null,
        rec.isRecovered ? 1 : 0,
        rec.lastActiveAt,
        rec.updatedAt
      );
    }
  });
}
