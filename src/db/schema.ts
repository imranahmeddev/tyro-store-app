/**
 * Versioned SQLite DDL partitioned strictly by store_id (tenantId).
 * Every table MUST include store_id TEXT NOT NULL and lead PKs/indexes with store_id.
 */

export const LATEST_SCHEMA_VERSION = 1;

export interface SQLiteExecutor {
  execAsync(source: string): Promise<void>;
  getFirstAsync<T>(source: string, ...params: unknown[]): Promise<T | null>;
  getAllAsync<T>(source: string, ...params: unknown[]): Promise<T[]>;
  runAsync(source: string, ...params: unknown[]): Promise<{ changes: number; lastInsertRowId: number }>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

const MIGRATION_V1_SQL = `
CREATE TABLE IF NOT EXISTS orders (
  store_id TEXT NOT NULL,
  id INTEGER NOT NULL,
  server_store_id INTEGER NOT NULL,
  order_number TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_email TEXT NULL,
  city TEXT NULL,
  postal_code TEXT NULL,
  shipping_address TEXT NOT NULL DEFAULT '',
  shipping_zone TEXT NULL,
  delivery_note TEXT NULL,
  status TEXT NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'cod',
  payment_status TEXT NOT NULL DEFAULT 'pending',
  payment_sender_number TEXT NULL,
  payment_txn_id TEXT NULL,
  coupon_code TEXT NULL,
  subtotal REAL NOT NULL DEFAULT 0,
  discount_amount REAL NOT NULL DEFAULT 0,
  shipping_cost REAL NOT NULL DEFAULT 0,
  tax_amount REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL DEFAULT 0,
  courier_provider TEXT NULL,
  courier_consignment_id TEXT NULL,
  courier_tracking_code TEXT NULL,
  courier_status TEXT NULL,
  admin_note TEXT NULL,
  fraud_check_json TEXT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT NULL,
  sync_state TEXT NOT NULL DEFAULT 'synced' CHECK (sync_state IN ('synced', 'pending', 'conflict')),
  PRIMARY KEY (store_id, id)
);

CREATE INDEX IF NOT EXISTS idx_orders_store_status_updated
  ON orders (store_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_store_number
  ON orders (store_id, order_number);
CREATE INDEX IF NOT EXISTS idx_orders_store_phone
  ON orders (store_id, customer_phone);

CREATE TABLE IF NOT EXISTS order_items (
  store_id TEXT NOT NULL,
  id INTEGER NOT NULL,
  order_id INTEGER NOT NULL,
  product_id INTEGER NULL,
  variant_id INTEGER NULL,
  product_name TEXT NOT NULL,
  variant_label TEXT NULL,
  image_url TEXT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price REAL NOT NULL DEFAULT 0,
  line_total REAL NOT NULL DEFAULT 0,
  is_digital INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (store_id, id),
  FOREIGN KEY (store_id, order_id) REFERENCES orders (store_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_order_items_store_order
  ON order_items (store_id, order_id);

CREATE TABLE IF NOT EXISTS products (
  store_id TEXT NOT NULL,
  id INTEGER NOT NULL,
  category_id INTEGER NULL,
  category_name TEXT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL DEFAULT '',
  sku TEXT NULL,
  price REAL NOT NULL DEFAULT 0,
  regular_price REAL NULL,
  sale_price REAL NULL,
  flash_sale_price REAL NULL,
  stock INTEGER NOT NULL DEFAULT 0,
  in_stock INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1,
  is_featured INTEGER NOT NULL DEFAULT 0,
  primary_image TEXT NULL,
  blurhash TEXT NULL,
  sales_count INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  deleted_at TEXT NULL,
  sync_state TEXT NOT NULL DEFAULT 'synced' CHECK (sync_state IN ('synced', 'pending', 'conflict')),
  PRIMARY KEY (store_id, id)
);

CREATE INDEX IF NOT EXISTS idx_products_store_sku
  ON products (store_id, sku);
CREATE INDEX IF NOT EXISTS idx_products_store_active_updated
  ON products (store_id, is_active, updated_at DESC);

CREATE TABLE IF NOT EXISTS product_variants (
  store_id TEXT NOT NULL,
  id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  type TEXT NULL,
  value TEXT NOT NULL,
  label TEXT NULL,
  sku TEXT NULL,
  color_code TEXT NULL,
  image_path TEXT NULL,
  price REAL NULL,
  stock INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  deleted_at TEXT NULL,
  PRIMARY KEY (store_id, id),
  FOREIGN KEY (store_id, product_id) REFERENCES products (store_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_variants_store_product
  ON product_variants (store_id, product_id);

CREATE TABLE IF NOT EXISTS customers (
  store_id TEXT NOT NULL,
  id INTEGER NOT NULL,
  name TEXT NOT NULL,
  email TEXT NULL,
  phone TEXT NULL,
  city TEXT NULL,
  address TEXT NULL,
  orders_count INTEGER NOT NULL DEFAULT 0,
  total_spent REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  deleted_at TEXT NULL,
  PRIMARY KEY (store_id, id)
);

CREATE INDEX IF NOT EXISTS idx_customers_store_phone
  ON customers (store_id, phone);

CREATE TABLE IF NOT EXISTS abandoned_checkouts (
  store_id TEXT NOT NULL,
  id INTEGER NOT NULL,
  session_id TEXT NOT NULL,
  customer_name TEXT NULL,
  customer_phone TEXT NULL,
  customer_email TEXT NULL,
  shipping_address TEXT NULL,
  cart_items_json TEXT NOT NULL DEFAULT '[]',
  cart_total REAL NOT NULL DEFAULT 0,
  admin_note TEXT NULL,
  is_recovered INTEGER NOT NULL DEFAULT 0,
  last_active_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT NULL,
  PRIMARY KEY (store_id, id)
);

CREATE TABLE IF NOT EXISTS dashboard_metrics (
  store_id TEXT NOT NULL,
  period_key TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  computed_at TEXT NOT NULL,
  PRIMARY KEY (store_id, period_key)
);

CREATE TABLE IF NOT EXISTS sync_cursors (
  store_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  last_synced_at TEXT NOT NULL,
  cursor TEXT NULL,
  last_sync_status TEXT NOT NULL DEFAULT 'idle',
  PRIMARY KEY (store_id, entity_type)
);

CREATE TABLE IF NOT EXISTS mutation_outbox (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('CREATE', 'UPDATE', 'DELETE')),
  endpoint TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('POST', 'PUT', 'PATCH', 'DELETE')),
  payload TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  base_updated_at TEXT NULL,
  base_version INTEGER NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_flight', 'failed', 'conflict')),
  retry_count INTEGER NOT NULL DEFAULT 0,
  next_retry_at TEXT NULL,
  created_at TEXT NOT NULL,
  last_error TEXT NULL,
  conflict_server_record TEXT NULL
);

CREATE INDEX IF NOT EXISTS idx_outbox_store_fifo
  ON mutation_outbox (store_id, status, created_at);
`;

export async function initializeDatabase(db: SQLiteExecutor): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `);

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const currentVersion = row?.user_version ?? 0;

  if (currentVersion < 1) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATION_V1_SQL);
      await db.execAsync('PRAGMA user_version = 1;');
    });
  }

  // Reset any stale in_flight items left by a hard kill/crash on previous run
  await db.runAsync(
    "UPDATE mutation_outbox SET status = 'pending' WHERE status = 'in_flight'"
  );
}
