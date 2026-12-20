/// <reference types="jest" />
import { buildOrderReceiptEscPos, sanitizeThermalText } from '@/printing/escpos';
import { hasStorePermission, resolveRolePermissions } from '@/security/rbac';
import { parseAndValidateQRPayload } from '@/security/secureVault';
import { compareSemver, resolveUpdateBaseUrls } from '@/services/appUpdateService';
import { OrderRecord } from '@/types/domain';
import { isValidBDPhone, normalizeBDPhone } from '@/utils/bd-format';

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Linking: { openURL: jest.fn(async () => undefined) },
}));

jest.mock('expo-crypto', () => ({
  randomUUID: () => require('node:crypto').randomUUID(),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: {
      version: '2.0.0',
      extra: { updateBaseUrl: 'https://updates.tyro.test' },
    },
  },
}));

jest.mock('expo-intent-launcher', () => ({
  startActivityAsync: jest.fn(async () => undefined),
}));

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

describe('Multi-Tenant Security, RBAC, BD Formatting & ESC/POS Builder', () => {
  it('validates QR pairing payloads strictly for schema, expiry, and HTTPS', () => {
    const valid = JSON.stringify({
      store_id: 2,
      store_name: 'Ghorer Bazar',
      base_url: 'https://ghorerbazar.com',
      pairing_token: '0123456789abcdef0123456789abcdef',
      currency: 'BDT',
      expires_at: new Date(Date.now() + 180_000).toISOString(),
    });

    const parsed = parseAndValidateQRPayload(valid, { allowInsecureDevHttp: false });
    expect(parsed.storeId).toBe(2);
    expect(parsed.baseUrl).toBe('https://ghorerbazar.com');

    const expired = JSON.stringify({
      store_id: 1,
      base_url: 'https://ghorerbazar.com',
      pairing_token: '0123456789abcdef0123456789abcdef',
      expires_at: '2020-01-01T00:00:00.000Z',
    });
    expect(() => parseAndValidateQRPayload(expired)).toThrow(/expired/i);

    const insecure = JSON.stringify({
      store_id: 1,
      base_url: 'http://ghorerbazar.com',
      pairing_token: '0123456789abcdef0123456789abcdef',
      expires_at: new Date(Date.now() + 180_000).toISOString(),
    });
    expect(() =>
      parseAndValidateQRPayload(insecure, { allowInsecureDevHttp: false })
    ).toThrow(/HTTPS/i);
  });

  it('enforces RBAC permission matrix across Owner, Manager, Order_Packer, and Support', () => {
    const packer = {
      role: 'Order_Packer',
      permissions: resolveRolePermissions('Order_Packer'),
    };
    expect(hasStorePermission(packer, 'orders.view')).toBe(true);
    expect(hasStorePermission(packer, 'orders.manage')).toBe(true);
    expect(hasStorePermission(packer, 'analytics.view')).toBe(false);
    expect(hasStorePermission(packer, 'products.create')).toBe(false);

    const support = {
      role: 'Support',
      permissions: resolveRolePermissions('Support'),
    };
    expect(hasStorePermission(support, 'customers.manage')).toBe(true);
    expect(hasStorePermission(support, 'orders.manage')).toBe(false);

    const manager = {
      role: 'Manager',
      permissions: resolveRolePermissions('Manager'),
    };
    expect(hasStorePermission(manager, 'analytics.view')).toBe(true);
    expect(hasStorePermission(manager, 'admins.manage')).toBe(false);
  });

  it('normalizes Bangladeshi 11-digit phone numbers accurately', () => {
    expect(normalizeBDPhone('+880 1712-345678')).toBe('01712345678');
    expect(normalizeBDPhone('8801812345678')).toBe('01812345678');
    expect(isValidBDPhone('+8801912345678')).toBe(true);
    expect(isValidBDPhone('01112345678')).toBe(false);
  });

  it('builds valid ESC/POS thermal receipt bytes with BDT fallback and cut command', () => {
    const order: OrderRecord = {
      id: 42,
      storeId: 'alpha::1',
      serverStoreId: 1,
      orderNumber: 'TYR-1042',
      customerName: 'Tanvir Hasan',
      customerPhone: '01711223344',
      shippingAddress: 'House 12, Banani, Dhaka',
      status: 'confirmed',
      paymentMethod: 'cod',
      paymentStatus: 'pending',
      subtotal: 1500,
      discountAmount: 100,
      shippingCost: 60,
      taxAmount: 0,
      total: 1460,
      courierProvider: 'steadfast',
      courierTrackingCode: 'SF-998877',
      version: 1,
      createdAt: '2026-12-10T10:00:00.000Z',
      updatedAt: '2026-12-10T10:00:00.000Z',
      syncState: 'synced',
      items: [
        {
          id: 1,
          storeId: 'alpha::1',
          orderId: 42,
          productName: 'Organic Honey 500g',
          quantity: 2,
          unitPrice: 750,
          lineTotal: 1500,
          isDigital: false,
        },
      ],
    };

    expect(sanitizeThermalText('৳1,460')).toBe('BDT 1,460');
    const bytes = buildOrderReceiptEscPos(order, 'Tyro Organics', '58mm');
    // Starts with ESC @ (0x1b, 0x40)
    expect(bytes[0]).toBe(0x1b);
    expect(bytes[1]).toBe(0x40);
    // Ends with GS V 1 (partial cut: 0x1d, 0x56, 0x01)
    expect(bytes[bytes.length - 3]).toBe(0x1d);
    expect(bytes[bytes.length - 2]).toBe(0x56);
    expect(bytes[bytes.length - 1]).toBe(0x01);
  });

  it('compares Semver releases and resolves dual update base URLs cleanly', () => {
    expect(compareSemver('v2.1.0', '2.0.0')).toBe(1);
    expect(compareSemver('2.0.10', '2.0.2')).toBe(1);
    expect(compareSemver('2.0.0', '2.0.0')).toBe(0);
    expect(compareSemver('1.9.9', '2.0.0')).toBe(-1);

    const urls = resolveUpdateBaseUrls('https://active-store.com/');
    expect(urls).toEqual(['https://active-store.com', 'https://updates.tyro.test']);
  });
});
