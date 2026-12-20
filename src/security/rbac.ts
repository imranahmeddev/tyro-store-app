import { RBACPermission, RoleName, StoreProfile } from '@/types/domain';

const ALL_PERMISSIONS: readonly RBACPermission[] = [
  'orders.view',
  'orders.manage',
  'products.view',
  'products.create',
  'customers.manage',
  'analytics.view',
  'messages.manage',
  'reviews.manage',
  'settings.manage',
  'admins.manage',
  'developer.view',
  'developer.manage',
  'themes.view',
  'themes.manage',
];

/**
 * Mirrors backend models/user.go EffectivePermissions / HasPermission.
 * Explicit permissions stored on the user always take precedence (except Owner/super_admin),
 * so Super Admin module-level CRUD toggles immediately reflect on mobile.
 */
export function resolveRolePermissions(
  role: RoleName,
  explicitPermissions?: string | string[] | null
): RBACPermission[] {
  const normalizedRole = String(role || '').trim();

  if (normalizedRole === 'super_admin' || normalizedRole === 'Owner') {
    return [...ALL_PERMISSIONS];
  }

  const parsed = parseExplicitPermissions(explicitPermissions);
  if (parsed.includes('*')) {
    return [...ALL_PERMISSIONS];
  }
  if (parsed.length > 0) {
    // Expand granular web CRUD aliases to mobile UI permissions
    const out = new Set<string>(parsed);
    if (out.has('orders.edit') || out.has('orders.create') || out.has('orders.delete')) out.add('orders.view');
    if (out.has('orders.edit')) out.add('orders.manage');
    if (out.has('products.edit') || out.has('products.delete')) {
      out.add('products.view');
      out.add('products.create');
    }
    if (out.has('customers.view') && !out.has('customers.manage')) {
      // keep read-only separated unless customers.manage is granted
    }
    return Array.from(out) as RBACPermission[];
  }

  if (normalizedRole === 'Manager' || normalizedRole === 'admin' || normalizedRole === 'manager') {
    return ALL_PERMISSIONS.filter((p) => p !== 'admins.manage');
  }

  if (normalizedRole === 'Order_Packer') {
    return ['orders.view', 'orders.manage', 'products.view'];
  }

  if (normalizedRole === 'Support') {
    return ['orders.view', 'customers.manage', 'messages.manage', 'reviews.manage'];
  }

  if (normalizedRole === 'staff') {
    return ['orders.view', 'orders.manage', 'products.view', 'customers.manage'];
  }

  return [];
}

export function parseExplicitPermissions(raw?: string | string[] | null): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === 'string');
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === 'string')
        : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function hasStorePermission(
  profile: Pick<StoreProfile, 'role' | 'permissions'> | null | undefined,
  permission: RBACPermission
): boolean {
  if (!profile) return false;
  if (profile.role === 'super_admin' || profile.role === 'Owner') {
    return true;
  }
  const effective = resolveRolePermissions(profile.role, profile.permissions);
  if (effective.includes(permission)) {
    return true;
  }
  return false;
}
