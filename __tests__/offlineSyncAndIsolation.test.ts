/// <reference types="jest" />
import {
  getOrderById,
  queryOrdersByStore,
  updateOrderOptimistic,
  upsertOrdersFromServer,
} from '@/db/repositories/ordersRepo';
/// <reference types="jest" />
import {
  listOutboxByStore,
  scheduleOutboxRetry,
} from '@/db/repositories/outboxRepo';
/// <reference types="jest" />
import {
  queryProductsByStore,
  updateProductOptimistic,
  upsertProductsFromServer,
} from '@/db/repositories/productsRepo';
/// <reference types="jest" />
import {
  HttpMutationExecutor,
  replayOutboxForStore,
  resolveConflictAcceptServer,
  resolveConflictKeepMine,
} from '@/db/syncEngine';
/// <reference types="jest" />
import { OrderRecord, ProductRecord, StoreProfile } from '@/types/domain';
/// <reference types="jest" />
import { isValidUUIDv4 } from '@/utils/uuid';
/// <reference types="jest" />
import { createTestDatabase, NodeSQLiteAdapter } from './helpers/nodeSqliteAdapter';

jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    const crypto = require('node:crypto');
    return crypto.randomUUID();
  },
}));

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

const STORE_A: StoreProfile = {
  tenantId: 'store-alpha.com::1',
  serverStoreId: 1,
  storeName: 'Alpha Store BD',
  baseUrl: 'https://store-alpha.com',
  currency: 'BDT',
  currencySymbol: '৳',
  role: 'Owner',
  permissions: ['orders.view', 'orders.manage', 'products.view', 'products.create'],
  user: { id: 1, name: 'Imran', email: 'imran@alpha.com', role: 'Owner' },
  connectedAt: '2026-12-01T00:00:00.000Z',
};

const STORE_B: StoreProfile = {
  ...STORE_A,
  tenantId: 'store-beta.com::1',
  storeName: 'Beta Fashion',
  baseUrl: 'https://store-beta.com',
};

function makeOrder(storeId: string, id: number, status: OrderRecord['status'] = 'pending'): OrderRecord {
  return {
    id,
    storeId,
    serverStoreId: 1,
    orderNumber: `ORD-${id}`,
    customerName: `Customer ${id}`,
    customerPhone: '01712345678',
    shippingAddress: 'Dhaka, Bangladesh',
    status,
    paymentMethod: 'cod',
    paymentStatus: 'pending',
    subtotal: 1000,
    discountAmount: 0,
    shippingCost: 60,
    taxAmount: 0,
    total: 1060,
    version: 1,
    createdAt: '2026-12-10T10:00:00.000Z',
    updatedAt: '2026-12-10T10:00:00.000Z',
    syncState: 'synced',
  };
}

function makeProduct(storeId: string, id: number): ProductRecord {
  return {
    id,
    storeId,
    name: `Product ${id} (${storeId})`,
    slug: `product-${id}`,
    sku: `SKU-${id}`,
    price: 550,
    stock: 15,
    inStock: true,
    isActive: true,
    isFeatured: false,
    salesCount: 4,
    version: 1,
    updatedAt: '2026-12-10T10:00:00.000Z',
    syncState: 'synced',
  };
}

describe('Offline-First SQLite Engine, Multi-Store Isolation & 409 Conflict Resolution', () => {
  let db: NodeSQLiteAdapter;

  beforeEach(async () => {
    db = await createTestDatabase();
  });

  afterEach(() => {
    db.close();
  });

  it('strictly partitions orders and products by store_id even with colliding numeric IDs', async () => {
    await upsertOrdersFromServer(db, STORE_A.tenantId, [makeOrder(STORE_A.tenantId, 101, 'pending')], []);
    await upsertOrdersFromServer(db, STORE_B.tenantId, [makeOrder(STORE_B.tenantId, 101, 'delivered')], []);

    await upsertProductsFromServer(db, STORE_A.tenantId, [makeProduct(STORE_A.tenantId, 50)], []);
    await upsertProductsFromServer(db, STORE_B.tenantId, [makeProduct(STORE_B.tenantId, 50)], []);

    await updateOrderOptimistic(db, STORE_A.tenantId, 101, { status: 'confirmed' });

    const ordersA = await queryOrdersByStore(db, STORE_A.tenantId);
    const ordersB = await queryOrdersByStore(db, STORE_B.tenantId);
    const productsA = await queryProductsByStore(db, STORE_A.tenantId);
    const productsB = await queryProductsByStore(db, STORE_B.tenantId);

    expect(ordersA).toHaveLength(1);
    expect(ordersA[0].status).toBe('confirmed');
    expect(ordersA[0].syncState).toBe('pending');

    expect(ordersB).toHaveLength(1);
    expect(ordersB[0].status).toBe('delivered');
    expect(ordersB[0].syncState).toBe('synced');

    expect(productsA[0].name).toContain(STORE_A.tenantId);
    expect(productsB[0].name).toContain(STORE_B.tenantId);
    expect(await listOutboxByStore(db, STORE_B.tenantId)).toHaveLength(0);
  });

  it('persists UUIDv4 X-Idempotency-Key and reuses the exact same key across 5xx retries', async () => {
    await upsertProductsFromServer(db, STORE_A.tenantId, [makeProduct(STORE_A.tenantId, 77)], []);
    const mutation = await updateProductOptimistic(db, STORE_A.tenantId, 77, { stock: 9, price: 499 });

    expect(isValidUUIDv4(mutation.idempotencyKey)).toBe(true);

    const seenKeys: string[] = [];
    let attempt = 0;

    const flakyExecutor: HttpMutationExecutor = {
      async execute(m) {
        attempt++;
        seenKeys.push(m.idempotencyKey);
        if (attempt === 1) {
          return { status: 503, data: { message: 'Temporary gateway timeout' } };
        }
        return {
          status: 200,
          data: {
            data: {
              id: 77,
              name: 'Product 77',
              slug: 'product-77',
              price: 499,
              stock: 9,
              is_active: true,
              version: 2,
              updated_at: '2026-12-10T10:05:00.000Z',
            },
          },
        };
      },
    };

    const firstPass = await replayOutboxForStore(db, STORE_A, flakyExecutor);
    expect(firstPass.retried).toBe(1);

    // Clear next_retry_at to simulate backoff elapsed
    await scheduleOutboxRetry(db, STORE_A.tenantId, mutation.id, 1, '2000-01-01T00:00:00.000Z', 'retry');

    const secondPass = await replayOutboxForStore(db, STORE_A, flakyExecutor);
    expect(secondPass.succeeded).toBe(1);
    expect(seenKeys).toHaveLength(2);
    expect(seenKeys[0]).toBe(seenKeys[1]);
    expect(await listOutboxByStore(db, STORE_A.tenantId)).toHaveLength(0);
  });

  it('enforces FIFO entity blocking on 409 Conflict without stalling independent entities', async () => {
    await upsertOrdersFromServer(
      db,
      STORE_A.tenantId,
      [makeOrder(STORE_A.tenantId, 101, 'pending'), makeOrder(STORE_A.tenantId, 102, 'pending')],
      []
    );

    await updateOrderOptimistic(db, STORE_A.tenantId, 101, { status: 'confirmed' });
    await updateOrderOptimistic(db, STORE_A.tenantId, 101, { adminNote: 'Packed' });
    await updateOrderOptimistic(db, STORE_A.tenantId, 102, { status: 'confirmed' });

    const dispatchedOrderIds: string[] = [];
    const executor: HttpMutationExecutor = {
      async execute(m) {
        dispatchedOrderIds.push(m.entityId);
        if (m.entityId === '101') {
          return {
            status: 409,
            data: {
              error: 'conflict',
              message: 'Order already cancelled on server',
              server_record: {
                id: 101,
                store_id: 1,
                order_number: 'ORD-101',
                customer_name: 'Customer 101',
                customer_phone: '01712345678',
                shipping_address: 'Dhaka',
                status: 'cancelled',
                payment_method: 'cod',
                payment_status: 'pending',
                total: 1060,
                version: 3,
                created_at: '2026-12-10T10:00:00.000Z',
                updated_at: '2026-12-10T11:00:00.000Z',
              },
            },
          };
        }
        return { status: 200, data: {} };
      },
    };

    const result = await replayOutboxForStore(db, STORE_A, executor);
    expect(result.conflicts).toBe(1);
    expect(result.succeeded).toBe(1);
    // Mutation #2 on Order 101 must NOT be dispatched while #1 is in conflict
    expect(dispatchedOrderIds).toEqual(['101', '102']);

    const remaining = await listOutboxByStore(db, STORE_A.tenantId);
    expect(remaining).toHaveLength(2);
    expect(remaining[0].status).toBe('conflict');
    expect(remaining[1].status).toBe('pending');
  });

  it('reconciles 409 Conflict via Accept Server and Keep Mine with fresh UUIDv4 key', async () => {
    await upsertOrdersFromServer(db, STORE_A.tenantId, [makeOrder(STORE_A.tenantId, 201, 'pending')], []);
    const original = await updateOrderOptimistic(db, STORE_A.tenantId, 201, { status: 'confirmed' });

    const conflictExecutor: HttpMutationExecutor = {
      async execute() {
        return {
          status: 409,
          data: {
            message: 'Modified by another manager',
            server_record: {
              id: 201,
              store_id: 1,
              order_number: 'ORD-201',
              customer_name: 'Customer 201',
              customer_phone: '01712345678',
              shipping_address: 'Dhaka',
              status: 'processing',
              payment_method: 'cod',
              payment_status: 'pending',
              total: 1060,
              version: 4,
              created_at: '2026-12-10T10:00:00.000Z',
              updated_at: '2026-12-10T12:00:00.000Z',
            },
          },
        };
      },
    };

    await replayOutboxForStore(db, STORE_A, conflictExecutor);
    const [conflictedItem] = await listOutboxByStore(db, STORE_A.tenantId);
    expect(conflictedItem.status).toBe('conflict');

    // Option B: Keep Mine -> generates new UUIDv4 key & updates client_updated_at
    await resolveConflictKeepMine(db, STORE_A.tenantId, conflictedItem);
    const [requeued] = await listOutboxByStore(db, STORE_A.tenantId);
    expect(requeued.status).toBe('pending');
    expect(requeued.idempotencyKey).not.toBe(original.idempotencyKey);
    expect(isValidUUIDv4(requeued.idempotencyKey)).toBe(true);
    expect(JSON.parse(requeued.payload).client_updated_at).toBe('2026-12-10T12:00:00.000Z');

    // Option A: Accept Server on a conflict
    await replayOutboxForStore(db, STORE_A, conflictExecutor);
    const [conflictedAgain] = await listOutboxByStore(db, STORE_A.tenantId);
    await resolveConflictAcceptServer(db, STORE_A.tenantId, conflictedAgain);

    const localOrder = await getOrderById(db, STORE_A.tenantId, 201);
    expect(localOrder?.status).toBe('processing');
    expect(localOrder?.syncState).toBe('synced');
    expect(await listOutboxByStore(db, STORE_A.tenantId)).toHaveLength(0);
  });

  it('protects pending offline edits during delta sync and applies deleted_ids tombstones', async () => {
    await upsertOrdersFromServer(
      db,
      STORE_A.tenantId,
      [makeOrder(STORE_A.tenantId, 301, 'pending'), makeOrder(STORE_A.tenantId, 302, 'pending')],
      []
    );
    await updateOrderOptimistic(db, STORE_A.tenantId, 301, { status: 'confirmed' });

    // Server sync brings old/different status for 301 and deletes 302
    await upsertOrdersFromServer(
      db,
      STORE_A.tenantId,
      [makeOrder(STORE_A.tenantId, 301, 'pending')],
      [302]
    );

    const order301 = await getOrderById(db, STORE_A.tenantId, 301);
    const order302 = await getOrderById(db, STORE_A.tenantId, 302);
    expect(order301?.status).toBe('confirmed');
    expect(order301?.syncState).toBe('pending');
    expect(order302).toBeNull();
  });
});
