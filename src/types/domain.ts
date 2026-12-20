export type RoleName =
  | 'Owner'
  | 'Manager'
  | 'Order_Packer'
  | 'Support'
  | 'super_admin'
  | 'admin'
  | 'manager'
  | 'staff'
  | string;

export type RBACPermission =
  | 'orders.view'
  | 'orders.manage'
  | 'products.view'
  | 'products.create'
  | 'customers.manage'
  | 'inventory.view'
  | 'inventory.manage'
  | 'finance.view'
  | 'finance.manage'
  | 'crm.view'
  | 'crm.manage'
  | 'analytics.view'
  | 'messages.manage'
  | 'reviews.manage'
  | 'settings.manage'
  | 'admins.manage'
  | 'developer.view'
  | 'developer.manage'
  | 'themes.view'
  | 'themes.manage';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  role: RoleName;
  permissions?: string | string[] | null;
}

export interface StoreProfile {
  /** Deterministic partition key: `${normalizedHost}::${serverStoreId}` */
  tenantId: string;
  serverStoreId: number;
  storeName: string;
  baseUrl: string;
  currency: string;
  currencySymbol: string;
  logoUrl?: string | null;
  role: RoleName;
  permissions: RBACPermission[];
  user: AuthUser;
  connectedAt: string;
  reauthRequired?: boolean;
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'completed'
  | 'cancelled'
  | 'returned'
  | 'fake';

export type PaymentMethod = 'cod' | 'bkash' | 'nagad' | 'sslcommerz' | string;
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded' | string;
export type CourierProvider = 'steadfast' | 'pathao' | 'redx';
export type SyncState = 'synced' | 'pending' | 'conflict';

export interface OrderItem {
  id: number;
  storeId: string;
  orderId: number;
  productId?: number | null;
  variantId?: number | null;
  productName: string;
  variantLabel?: string | null;
  imageUrl?: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  isDigital: boolean;
}

export interface FraudCourierBreakdown {
  courier: string;
  totalParcel: number;
  successParcel: number;
  cancelParcel: number;
  successRatio: number;
}

export interface FraudCheckResult {
  phone: string;
  totalParcels: number;
  totalDelivered: number;
  totalCancelled: number;
  successRatio: number;
  riskLevel: 'low' | 'medium' | 'high' | 'unknown';
  couriers: FraudCourierBreakdown[];
  checkedAt: string;
}

export interface OrderRecord {
  id: number;
  storeId: string;
  serverStoreId: number;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  city?: string | null;
  postalCode?: string | null;
  shippingAddress: string;
  shippingZone?: string | null;
  deliveryNote?: string | null;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentSenderNumber?: string | null;
  paymentTxnId?: string | null;
  couponCode?: string | null;
  subtotal: number;
  discountAmount: number;
  shippingCost: number;
  taxAmount: number;
  total: number;
  courierProvider?: CourierProvider | string | null;
  courierConsignmentId?: string | null;
  courierTrackingCode?: string | null;
  courierStatus?: string | null;
  adminNote?: string | null;
  fraudCheck?: FraudCheckResult | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  syncState: SyncState;
  items?: OrderItem[];
}

export interface ProductVariant {
  id: number;
  storeId: string;
  productId: number;
  type?: string | null;
  value: string;
  label?: string | null;
  sku?: string | null;
  colorCode?: string | null;
  imagePath?: string | null;
  price?: number | null;
  stock: number;
  isActive: boolean;
  version: number;
  updatedAt: string;
}

export interface ProductRecord {
  id: number;
  storeId: string;
  categoryId?: number | null;
  categoryName?: string | null;
  name: string;
  slug: string;
  sku?: string | null;
  price: number;
  regularPrice?: number | null;
  salePrice?: number | null;
  flashSalePrice?: number | null;
  stock: number;
  inStock: boolean;
  isActive: boolean;
  isFeatured: boolean;
  primaryImage?: string | null;
  blurhash?: string | null;
  salesCount: number;
  version: number;
  updatedAt: string;
  deletedAt?: string | null;
  syncState: SyncState;
  variants?: ProductVariant[];
}

export interface CustomerRecord {
  id: number;
  storeId: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  city?: string | null;
  address?: string | null;
  ordersCount: number;
  totalSpent: number;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface AbandonedCartItem {
  productId?: number;
  name: string;
  variant?: string | null;
  quantity: number;
  unitPrice: number;
  imageUrl?: string | null;
}

export interface AbandonedCheckoutRecord {
  id: number;
  storeId: string;
  sessionId: string;
  customerName?: string | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
  shippingAddress?: string | null;
  items: AbandonedCartItem[];
  cartTotal: number;
  adminNote?: string | null;
  isRecovered: boolean;
  lastActiveAt: string;
  updatedAt: string;
}

export type OutboxOperation = 'CREATE' | 'UPDATE' | 'DELETE';
export type OutboxMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type OutboxStatus = 'pending' | 'in_flight' | 'failed' | 'conflict';
export type OutboxEntityType = 'order' | 'product' | 'courier' | 'abandoned';

export interface OutboxMutation {
  id: string;
  storeId: string;
  entityType: OutboxEntityType;
  entityId: string;
  operation: OutboxOperation;
  endpoint: string;
  method: OutboxMethod;
  payload: string;
  idempotencyKey: string;
  baseUpdatedAt?: string | null;
  baseVersion?: number | null;
  status: OutboxStatus;
  retryCount: number;
  nextRetryAt?: string | null;
  createdAt: string;
  lastError?: string | null;
  conflictServerRecord?: string | null;
}

export interface SyncCursor {
  storeId: string;
  entityType: 'orders' | 'products' | 'customers' | 'abandoned';
  lastSyncedAt: string;
  cursor?: string | null;
  lastSyncStatus: 'idle' | 'syncing' | 'error';
}

export type AnalyticsPeriod = 'today' | '7d' | '30d' | 'custom';

export interface AnalyticsSummary {
  period: AnalyticsPeriod;
  netSales: number;
  totalOrders: number;
  pendingOrders: number;
  pendingCourier: number;
  deliveredOrders: number;
  returnedOrCancelled: number;
  returnRatePercent: number;
  codSharePercent: number;
  dailySeries: { label: string; sales: number; orders: number }[];
  topSkus: { id: number; name: string; sku: string; stock: number; revenue: number; unitsSold: number }[];
}

export interface CourierDispatchInput {
  provider: CourierProvider;
  note?: string;
  cityId?: number;
  zoneId?: number;
  areaId?: number;
}

export interface CourierDispatchResult {
  provider: CourierProvider;
  consignmentId: string;
  trackingCode: string;
  courierStatus: string;
}

export interface StoreNotificationPrefs {
  enabled: boolean;
  newOrderChime: boolean;
  courierUpdates: boolean;
  lowStockAlerts: boolean;
}

export interface MobileHQPulse {
  store_id: number;
  tenant_id?: string;
  store_name?: string;
  currency_symbol?: string;
  net_profit: number;
  gross_revenue: number;
  ad_spend: number;
  pending_cod: number;
  live_rto_percent: number;
  placed_orders: number;
  delivered_orders: number;
  active_anomalies: number;
  daily_series: { date: string; net_profit: number; revenue: number; orders: number }[];
  server_timestamp?: string;
}

export interface MobileAnomaly {
  id: number;
  store_id: number;
  detected_at: string;
  metric: string;
  severity: 'warning' | 'critical' | string;
  z_score: number;
  baseline_val: number;
  current_val: number;
  summary: string;
  is_resolved: boolean;
}
