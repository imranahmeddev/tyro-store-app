import { SQLiteExecutor } from '@/db/schema';
import { OutboxMutation, ProductRecord, ProductVariant, SyncState } from '@/types/domain';
import { nowIsoUtc } from '@/utils/bd-format';
import { insertOutboxMutation } from './outboxRepo';

interface ProductRow {
  store_id: string;
  id: number;
  category_id: number | null;
  category_name: string | null;
  name: string;
  slug: string;
  sku: string | null;
  price: number;
  regular_price: number | null;
  sale_price: number | null;
  flash_sale_price: number | null;
  stock: number;
  in_stock: number;
  is_active: number;
  is_featured: number;
  primary_image: string | null;
  blurhash: string | null;
  sales_count: number;
  version: number;
  updated_at: string;
  deleted_at: string | null;
  sync_state: SyncState;
}

interface VariantRow {
  store_id: string;
  id: number;
  product_id: number;
  type: string | null;
  value: string;
  label: string | null;
  sku: string | null;
  color_code: string | null;
  image_path: string | null;
  price: number | null;
  stock: number;
  is_active: number;
  version: number;
  updated_at: string;
}

function mapProduct(row: ProductRow, variants?: ProductVariant[]): ProductRecord {
  return {
    id: row.id,
    storeId: row.store_id,
    categoryId: row.category_id,
    categoryName: row.category_name,
    name: row.name,
    slug: row.slug,
    sku: row.sku,
    price: row.price,
    regularPrice: row.regular_price,
    salePrice: row.sale_price,
    flashSalePrice: row.flash_sale_price,
    stock: row.stock,
    inStock: row.in_stock === 1,
    isActive: row.is_active === 1,
    isFeatured: row.is_featured === 1,
    primaryImage: row.primary_image,
    blurhash: row.blurhash,
    salesCount: row.sales_count,
    version: row.version,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    syncState: row.sync_state,
    variants,
  };
}

function mapVariant(row: VariantRow): ProductVariant {
  return {
    id: row.id,
    storeId: row.store_id,
    productId: row.product_id,
    type: row.type,
    value: row.value,
    label: row.label,
    sku: row.sku,
    colorCode: row.color_code,
    imagePath: row.image_path,
    price: row.price,
    stock: row.stock,
    isActive: row.is_active === 1,
    version: row.version,
    updatedAt: row.updated_at,
  };
}

export async function queryProductsByStore(
  db: SQLiteExecutor,
  storeId: string,
  options: { search?: string; filter?: 'all' | 'low_stock' | 'inactive'; limit?: number } = {}
): Promise<ProductRecord[]> {
  const conditions: string[] = ['store_id = ?', 'deleted_at IS NULL'];
  const params: unknown[] = [storeId];

  if (options.filter === 'low_stock') {
    conditions.push('stock <= 5');
  } else if (options.filter === 'inactive') {
    conditions.push('is_active = 0');
  }

  if (options.search && options.search.trim() !== '') {
    const term = `%${options.search.trim()}%`;
    conditions.push('(name LIKE ? OR sku LIKE ? OR slug LIKE ?)');
    params.push(term, term, term);
  }

  params.push(options.limit ?? 250);

  const rows = await db.getAllAsync<ProductRow>(
    `SELECT * FROM products
     WHERE ${conditions.join(' AND ')}
     ORDER BY updated_at DESC, id DESC
     LIMIT ?`,
    ...params
  );

  return rows.map((r) => mapProduct(r));
}

export async function findProductByBarcodeOrSku(
  db: SQLiteExecutor,
  storeId: string,
  code: string
): Promise<ProductRecord | null> {
  const trimmed = code.trim();
  if (!trimmed) return null;

  const row = await db.getFirstAsync<ProductRow>(
    `SELECT * FROM products
     WHERE store_id = ? AND deleted_at IS NULL AND (LOWER(sku) = LOWER(?) OR CAST(id AS TEXT) = ?)
     LIMIT 1`,
    storeId,
    trimmed,
    trimmed
  );
  if (row) return mapProduct(row);

  const variant = await db.getFirstAsync<VariantRow>(
    `SELECT * FROM product_variants
     WHERE store_id = ? AND deleted_at IS NULL AND LOWER(sku) = LOWER(?)
     LIMIT 1`,
    storeId,
    trimmed
  );
  if (!variant) return null;
  return getProductById(db, storeId, variant.product_id);
}

export async function getProductById(
  db: SQLiteExecutor,
  storeId: string,
  productId: number
): Promise<ProductRecord | null> {
  const row = await db.getFirstAsync<ProductRow>(
    `SELECT * FROM products WHERE store_id = ? AND id = ? AND deleted_at IS NULL`,
    storeId,
    productId
  );
  if (!row) return null;

  const variantRows = await db.getAllAsync<VariantRow>(
    `SELECT * FROM product_variants
     WHERE store_id = ? AND product_id = ? AND deleted_at IS NULL
     ORDER BY id ASC`,
    storeId,
    productId
  );

  return mapProduct(row, variantRows.map(mapVariant));
}

export async function upsertProductsFromServer(
  db: SQLiteExecutor,
  storeId: string,
  records: ProductRecord[],
  deletedIds: number[]
): Promise<void> {
  if (records.length === 0 && deletedIds.length === 0) return;

  await db.withTransactionAsync(async () => {
    for (const rec of records) {
      const existing = await db.getFirstAsync<{ sync_state: SyncState }>(
        `SELECT sync_state FROM products WHERE store_id = ? AND id = ?`,
        storeId,
        rec.id
      );

      if (existing && (existing.sync_state === 'pending' || existing.sync_state === 'conflict')) {
        continue;
      }

      await db.runAsync(
        `INSERT INTO products (
          store_id, id, category_id, category_name, name, slug, sku,
          price, regular_price, sale_price, flash_sale_price, stock, in_stock,
          is_active, is_featured, primary_image, blurhash, sales_count,
          version, updated_at, deleted_at, sync_state
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced')
        ON CONFLICT(store_id, id) DO UPDATE SET
          category_id = excluded.category_id,
          category_name = excluded.category_name,
          name = excluded.name,
          slug = excluded.slug,
          sku = excluded.sku,
          price = excluded.price,
          regular_price = excluded.regular_price,
          sale_price = excluded.sale_price,
          flash_sale_price = excluded.flash_sale_price,
          stock = excluded.stock,
          in_stock = excluded.in_stock,
          is_active = excluded.is_active,
          is_featured = excluded.is_featured,
          primary_image = excluded.primary_image,
          blurhash = excluded.blurhash,
          sales_count = excluded.sales_count,
          version = excluded.version,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at,
          sync_state = 'synced'`,
        storeId,
        rec.id,
        rec.categoryId ?? null,
        rec.categoryName ?? null,
        rec.name,
        rec.slug,
        rec.sku ?? null,
        rec.price,
        rec.regularPrice ?? null,
        rec.salePrice ?? null,
        rec.flashSalePrice ?? null,
        rec.stock,
        rec.inStock ? 1 : 0,
        rec.isActive ? 1 : 0,
        rec.isFeatured ? 1 : 0,
        rec.primaryImage ?? null,
        rec.blurhash ?? null,
        rec.salesCount,
        rec.version,
        rec.updatedAt,
        rec.deletedAt ?? null
      );

      if (rec.variants && rec.variants.length > 0) {
        await db.runAsync(
          `DELETE FROM product_variants WHERE store_id = ? AND product_id = ?`,
          storeId,
          rec.id
        );
        for (const v of rec.variants) {
          await db.runAsync(
            `INSERT INTO product_variants (
              store_id, id, product_id, type, value, label, sku, color_code,
              image_path, price, stock, is_active, version, updated_at, deleted_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
            storeId,
            v.id,
            rec.id,
            v.type ?? null,
            v.value,
            v.label ?? null,
            v.sku ?? null,
            v.colorCode ?? null,
            v.imagePath ?? null,
            v.price ?? null,
            v.stock,
            v.isActive ? 1 : 0,
            v.version,
            v.updatedAt
          );
        }
      }
    }

    const deletedNow = nowIsoUtc();
    for (const delId of deletedIds) {
      await db.runAsync(
        `UPDATE products SET deleted_at = ?, sync_state = 'synced' WHERE store_id = ? AND id = ?`,
        deletedNow,
        storeId,
        delId
      );
    }
  });
}

export async function updateProductOptimistic(
  db: SQLiteExecutor,
  storeId: string,
  productId: number,
  changes: { price?: number; stock?: number; isActive?: boolean }
): Promise<OutboxMutation> {
  let createdMutation: OutboxMutation | null = null;

  await db.withTransactionAsync(async () => {
    const current = await db.getFirstAsync<ProductRow>(
      `SELECT * FROM products WHERE store_id = ? AND id = ? AND deleted_at IS NULL`,
      storeId,
      productId
    );
    if (!current) {
      throw new Error(`Product ${productId} not found in store ${storeId}`);
    }

    const nextPrice = changes.price !== undefined ? changes.price : current.price;
    const nextStock = changes.stock !== undefined ? changes.stock : current.stock;
    const nextActive =
      changes.isActive !== undefined ? (changes.isActive ? 1 : 0) : current.is_active;

    await db.runAsync(
      `UPDATE products
       SET price = ?, stock = ?, in_stock = ?, is_active = ?, sync_state = 'pending'
       WHERE store_id = ? AND id = ?`,
      nextPrice,
      nextStock,
      nextStock > 0 ? 1 : 0,
      nextActive,
      storeId,
      productId
    );

    const payload: Record<string, unknown> = {
      client_updated_at: current.updated_at,
    };
    if (changes.price !== undefined) payload.price = changes.price;
    if (changes.stock !== undefined) payload.stock = changes.stock;
    if (changes.isActive !== undefined) payload.is_active = changes.isActive;

    createdMutation = await insertOutboxMutation(db, {
      storeId,
      entityType: 'product',
      entityId: String(productId),
      operation: 'UPDATE',
      endpoint: `/api/v1/mobile/products/${productId}`,
      method: 'PATCH',
      payload,
      baseUpdatedAt: current.updated_at,
      baseVersion: current.version,
    });
  });

  if (!createdMutation) {
    throw new Error('Failed to enqueue product mutation');
  }
  return createdMutation;
}

export async function markProductSyncState(
  db: SQLiteExecutor,
  storeId: string,
  productId: number,
  syncState: SyncState,
  serverRecord?: ProductRecord
): Promise<void> {
  if (serverRecord) {
    await db.runAsync(
      `UPDATE products
       SET price = ?, stock = ?, in_stock = ?, is_active = ?, version = ?, updated_at = ?, sync_state = ?
       WHERE store_id = ? AND id = ?`,
      serverRecord.price,
      serverRecord.stock,
      serverRecord.stock > 0 ? 1 : 0,
      serverRecord.isActive ? 1 : 0,
      serverRecord.version,
      serverRecord.updatedAt,
      syncState,
      storeId,
      productId
    );
    return;
  }

  await db.runAsync(
    `UPDATE products SET sync_state = ? WHERE store_id = ? AND id = ?`,
    syncState,
    storeId,
    productId
  );
}
