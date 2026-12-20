import React from 'react';
import { hasStorePermission } from '@/security/rbac';
import { useSessionStore } from '@/state/sessionStore';
import { RBACPermission } from '@/types/domain';

export function usePermission(permission: RBACPermission): boolean {
  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const profiles = useSessionStore((s) => s.profiles);
  const active = profiles.find((p) => p.tenantId === activeTenantId) ?? null;
  return hasStorePermission(active, permission);
}

interface PermissionGuardProps {
  permission: RBACPermission;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

export function PermissionGuard({
  permission,
  fallback = null,
  children,
}: PermissionGuardProps): React.ReactNode {
  const allowed = usePermission(permission);
  if (!allowed) return fallback;
  return children;
}
