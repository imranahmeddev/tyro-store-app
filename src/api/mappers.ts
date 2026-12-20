import {
  AbandonedCheckoutRecord,
  CustomerRecord,
  FraudCheckResult,
  OrderItem,
  OrderRecord,
  OrderStatus,
  ProductRecord,
  ProductVariant,
} from '@/types/domain';
import { normalizeBDPhone, nowIsoUtc } from '@/utils/bd-format';

function str(val: unknown, fallback = ''): string {
  if (typeof val === 'string') return val;
  if (typeof val === 'number') return String(val);
  return fallback;
}

function optStr(val: unknown): string | null {
  if (typeof val === 'string' && val.length > 0) return val;
  return null;
}

function num(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function optNum(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export function mapServerOrder(raw: Record<string, unknown>, tenantId: string): OrderRecord {
  const rawItems = Array.isArray(raw.items) ? (raw.items as Record<string, unknown>[]) : undefined;
  const orderId = num(raw.id);

  const items: OrderItem[] | undefined = rawItems?.map((it) => ({
    id: num(it.id),
    storeId: tenantId,
    orderId,
    productId: optNum(it.product_id),
    variantId: optNum(it.variant_id),
    productName: str(it.product_name, 'Item'),
    variantLabel: optStr(it.variant_label ?? it.variant),
    imageUrl: optStr(it.image_url),
    quantity: Math.max(1, num(it.quantity, 1)),
    unitPrice: num(it.unit_price),
    lineTotal: num(it.line_total),
    isDigital: Boolean(it.is_digital),
  }));

  return {
    id: orderId,
    storeId: tenantId,
    serverStoreId: num(raw.store_id, 1),
    orderNumber: str(raw.order_number, `#${orderId}`),
    customerName: str(raw.customer_name, 'Customer'),
    customerPhone: str(raw.customer_phone, ''),
    customerEmail: optStr(raw.customer_email),
    city: optStr(raw.city),
    postalCode: optStr(raw.postal_code),
    shippingAddress: str(raw.shipping_address, ''),
    shippingZone: optStr(raw.shipping_zone),
    deliveryNote: optStr(raw.delivery_note),
    status: (str(raw.status, 'pending').toLowerCase() as OrderStatus) || 'pending',
    paymentMethod: str(raw.payment_method, 'cod'),
    paymentStatus: str(raw.payment_status, 'pending'),
    paymentSenderNumber: optStr(raw.payment_sender_number),
    paymentTxnId: optStr(raw.payment_txn_id ?? raw.payment_trx_id),
    couponCode: optStr(raw.coupon_code),
    subtotal: num(raw.subtotal),
    discountAmount: num(raw.discount_amount),
    shippingCost: num(raw.shipping_cost ?? raw.shipping_charge),
    taxAmount: num(raw.tax_amount ?? raw.tax),
    total: num(raw.total),
    courierProvider: optStr(raw.courier_provider),
    courierConsignmentId: optStr(raw.courier_consignment_id),
    courierTrackingCode: optStr(raw.courier_tracking_code),
    courierStatus: optStr(raw.courier_status),
    adminNote: optStr(raw.admin_note ?? raw.internal_note),
    fraudCheck: null,
    version: Math.max(1, num(raw.version, 1)),
    createdAt: str(raw.created_at, nowIsoUtc()),
    updatedAt: str(raw.updated_at, nowIsoUtc()),
    deletedAt: optStr(raw.deleted_at),
    syncState: 'synced',
    items,
  };
}

export function mapServerProduct(raw: Record<string, unknown>, tenantId: string): ProductRecord {
  const productId = num(raw.id);
  const rawVariants = Array.isArray(raw.variants)
    ? (raw.variants as Record<string, unknown>[])
    : undefined;

  const variants: ProductVariant[] | undefined = rawVariants?.map((v) => ({
    id: num(v.id),
    storeId: tenantId,
    productId,
    type: optStr(v.type),
    value: str(v.value, ''),
    label: optStr(v.label),
    sku: optStr(v.sku),
    colorCode: optStr(v.color_code),
    imagePath: optStr(v.image_path),
    price: optNum(v.price),
    stock: num(v.stock),
    isActive: v.is_active === undefined ? true : Boolean(v.is_active),
    version: Math.max(1, num(v.version, 1)),
    updatedAt: str(v.updated_at, nowIsoUtc()),
  }));

  const images = Array.isArray(raw.images) ? (raw.images as Record<string, unknown>[]) : [];
  const firstImage =
    optStr(raw.primary_image) ??
    optStr(raw.thumbnail_url) ??
    (images.length > 0 ? optStr(images[0].url ?? images[0].image_path ?? images[0].path) : null);

  const category = raw.category as Record<string, unknown> | undefined;

  return {
    id: productId,
    storeId: tenantId,
    categoryId: optNum(raw.category_id),
    categoryName: category ? optStr(category.name) : optStr(raw.category_name),
    name: str(raw.name, 'Product'),
    slug: str(raw.slug, ''),
    sku: optStr(raw.sku),
    price: num(raw.price),
    regularPrice: optNum(raw.regular_price),
    salePrice: optNum(raw.sale_price),
    flashSalePrice: optNum(raw.flash_sale_price),
    stock: num(raw.stock),
    inStock: raw.in_stock === undefined ? num(raw.stock) > 0 : Boolean(raw.in_stock),
    isActive: raw.is_active === undefined ? true : Boolean(raw.is_active),
    isFeatured: Boolean(raw.is_featured),
    primaryImage: firstImage,
    blurhash: optStr(raw.blurhash),
    salesCount: num(raw.sales_count),
    version: Math.max(1, num(raw.version, 1)),
    updatedAt: str(raw.updated_at, nowIsoUtc()),
    deletedAt: optStr(raw.deleted_at),
    syncState: 'synced',
    variants,
  };
}

export function mapServerCustomer(raw: Record<string, unknown>, tenantId: string): CustomerRecord {
  return {
    id: num(raw.id),
    storeId: tenantId,
    name: str(raw.name, 'Customer'),
    email: optStr(raw.email),
    phone: optStr(raw.phone),
    city: optStr(raw.city),
    address: optStr(raw.address),
    ordersCount: num(raw.orders_count),
    totalSpent: num(raw.total_spent),
    updatedAt: str(raw.updated_at, nowIsoUtc()),
    deletedAt: optStr(raw.deleted_at),
  };
}

export function mapServerAbandonedCheckout(
  raw: Record<string, unknown>,
  tenantId: string
): AbandonedCheckoutRecord {
  let itemsRaw: unknown[] = [];
  if (Array.isArray(raw.cart_items)) {
    itemsRaw = raw.cart_items;
  } else if (typeof raw.cart_items_json === 'string') {
    try {
      const parsed = JSON.parse(raw.cart_items_json);
      if (Array.isArray(parsed)) itemsRaw = parsed;
    } catch {
      itemsRaw = [];
    }
  }

  return {
    id: num(raw.id),
    storeId: tenantId,
    sessionId: str(raw.session_id, String(raw.id ?? '')),
    customerName: optStr(raw.customer_name),
    customerPhone: optStr(raw.customer_phone),
    customerEmail: optStr(raw.customer_email),
    shippingAddress: optStr(raw.shipping_address),
    items: itemsRaw.map((item) => {
      const it = item as Record<string, unknown>;
      return {
        productId: optNum(it.product_id) ?? undefined,
        name: str(it.name ?? it.product_name, 'Item'),
        variant: optStr(it.variant ?? it.variant_label),
        quantity: Math.max(1, num(it.quantity, 1)),
        unitPrice: num(it.unit_price ?? it.price),
        imageUrl: optStr(it.image_url),
      };
    }),
    cartTotal: num(raw.cart_total ?? raw.total),
    adminNote: optStr(raw.admin_note),
    isRecovered: Boolean(raw.is_recovered),
    lastActiveAt: str(raw.last_active_at ?? raw.updated_at, nowIsoUtc()),
    updatedAt: str(raw.updated_at, nowIsoUtc()),
  };
}

export function parseBdCourierFraudResponse(
  raw: Record<string, unknown> | null | undefined,
  phone: string
): FraudCheckResult {
  const normalizedPhone = normalizeBDPhone(phone);
  const courierData = (raw?.courierData ?? raw?.data ?? raw ?? {}) as Record<string, unknown>;
  const summary = (courierData.summary ?? {}) as Record<string, unknown>;

  const couriers: FraudCheckResult['couriers'] = [];
  let sumTotal = 0;
  let sumDelivered = 0;
  let sumCancelled = 0;

  for (const key of ['steadfast', 'pathao', 'redx', 'paperfly']) {
    const entry = courierData[key] as Record<string, unknown> | undefined;
    if (!entry || typeof entry !== 'object') continue;
    const totalParcel = num(entry.total_parcel ?? entry.total);
    const successParcel = num(entry.success_parcel ?? entry.delivered);
    const cancelParcel = num(entry.cancelled_parcel ?? entry.cancel ?? totalParcel - successParcel);
    const ratio =
      totalParcel > 0 ? Number(((successParcel / totalParcel) * 100).toFixed(1)) : 0;

    sumTotal += totalParcel;
    sumDelivered += successParcel;
    sumCancelled += cancelParcel;

    couriers.push({
      courier: key.toUpperCase(),
      totalParcel,
      successParcel,
      cancelParcel,
      successRatio: ratio,
    });
  }

  const totalParcels = num(summary.total_parcel, sumTotal);
  const totalDelivered = num(summary.success_parcel, sumDelivered);
  const totalCancelled = num(summary.cancelled_parcel, sumCancelled);
  const successRatio =
    num(summary.success_ratio, -1) >= 0
      ? Number(num(summary.success_ratio).toFixed(1))
      : totalParcels > 0
      ? Number(((totalDelivered / totalParcels) * 100).toFixed(1))
      : 0;

  let riskLevel: FraudCheckResult['riskLevel'] = 'unknown';
  if (totalParcels > 0) {
    if (successRatio >= 85) riskLevel = 'low';
    else if (successRatio >= 60) riskLevel = 'medium';
    else riskLevel = 'high';
  }

  return {
    phone: normalizedPhone,
    totalParcels,
    totalDelivered,
    totalCancelled,
    successRatio,
    riskLevel,
    couriers,
    checkedAt: nowIsoUtc(),
  };
}
