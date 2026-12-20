import { QueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import {
  bindApiSessionProvider,
  fetchCurrentUserPermissions,
  fetchUserThemePreferences,
  updateUserThemePreferences,
} from '@/api/client';
import {
  BentoPaletteId,
  DEFAULT_MOBILE_THEME_PREFS,
  MobileThemePrefs,
  ThemeDensity,
  ThemeMode,
  ThemeRadius,
} from '@/constants/theme';
import { getDatabase } from '@/db/client';
import { getOutboxCounts } from '@/db/repositories/outboxRepo';
import {
  getLastSyncTimestamp,
  replayOutboxForStore,
  runDeltaSyncForStore,
} from '@/db/syncEngine';
import {
  deleteStoreToken,
  getOrCreateDeviceId,
  loadActiveTenantId,
  loadBiometricLockEnabled,
  loadNotificationPrefs,
  loadStoreProfiles,
  loadThemePrefs,
  saveActiveTenantId,
  saveBiometricLockEnabled,
  saveNotificationPrefs,
  saveStoreProfiles,
  saveStoreToken,
  saveThemePrefs,
} from '@/security/secureVault';
import { StoreNotificationPrefs, StoreProfile } from '@/types/domain';

export const appQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 30,
      gcTime: 1000 * 60 * 5,
      retry: 1,
    },
  },
});

const DEFAULT_NOTIF_PREFS: StoreNotificationPrefs = {
  enabled: true,
  newOrderChime: true,
  courierUpdates: true,
  lowStockAlerts: true,
};

interface SessionState {
  isInitialized: boolean;
  isSwitchingStore: boolean;
  isSyncing: boolean;
  isOnline: boolean;
  deviceId: string | null;
  profiles: StoreProfile[];
  activeTenantId: string | null;
  biometricLockEnabled: boolean;
  isAppLocked: boolean;
  privacyShieldVisible: boolean;
  outboxCounts: { pending: number; failed: number; conflict: number; total: number };
  lastSyncedAt: string | null;
  lastSyncError: string | null;
  syncRevision: number;
  notificationPrefs: Record<string, StoreNotificationPrefs>;
  themePrefs: MobileThemePrefs;

  initialize: () => Promise<void>;
  getActiveProfile: () => StoreProfile | null;
  addOrUpdateStore: (profile: StoreProfile, token: string) => Promise<void>;
  switchStoreAtomically: (targetTenantId: string) => Promise<void>;
  removeStore: (tenantId: string) => Promise<void>;
  markStoreReauthRequired: (tenantId: string) => Promise<void>;
  setBiometricLockEnabled: (enabled: boolean) => Promise<void>;
  setAppLocked: (locked: boolean) => void;
  setPrivacyShieldVisible: (visible: boolean) => void;
  setOnline: (online: boolean) => void;
  updateNotificationPrefs: (tenantId: string, prefs: Partial<StoreNotificationPrefs>) => Promise<void>;
  updateThemePrefs: (patch: Partial<MobileThemePrefs>, options?: { skipRemote?: boolean }) => Promise<void>;
  syncThemeFromWeb: () => Promise<void>;
  refreshOutboxCounts: () => Promise<void>;
  triggerSyncNow: (options?: { replayOnly?: boolean }) => Promise<void>;
  bumpSyncRevision: () => void;
}

let activeSyncAbort: AbortController | null = null;

export const useSessionStore = create<SessionState>((set, get) => ({
  isInitialized: false,
  isSwitchingStore: false,
  isSyncing: false,
  isOnline: true,
  deviceId: null,
  profiles: [],
  activeTenantId: null,
  biometricLockEnabled: false,
  isAppLocked: false,
  privacyShieldVisible: false,
  outboxCounts: { pending: 0, failed: 0, conflict: 0, total: 0 },
  lastSyncedAt: null,
  lastSyncError: null,
  syncRevision: 0,
  notificationPrefs: {},
  themePrefs: DEFAULT_MOBILE_THEME_PREFS,

  getActiveProfile: () => {
    const { profiles, activeTenantId } = get();
    if (!activeTenantId) return null;
    return profiles.find((p) => p.tenantId === activeTenantId) ?? null;
  },

  initialize: async () => {
    if (get().isInitialized) return;
    try {
      const [deviceId, profiles, storedActiveId, biometricEnabled, notifPrefs, storedTheme] = await Promise.all([
        getOrCreateDeviceId(),
        loadStoreProfiles(),
        loadActiveTenantId(),
        loadBiometricLockEnabled(),
        loadNotificationPrefs(),
        loadThemePrefs(),
      ]);

      const mergedTheme: MobileThemePrefs = {
        ...DEFAULT_MOBILE_THEME_PREFS,
        ...(storedTheme
          ? {
              mode: (storedTheme.mode as ThemeMode) ?? DEFAULT_MOBILE_THEME_PREFS.mode,
              palette: (storedTheme.palette as BentoPaletteId) ?? DEFAULT_MOBILE_THEME_PREFS.palette,
              radius: (storedTheme.radius as ThemeRadius) ?? DEFAULT_MOBILE_THEME_PREFS.radius,
              density: (storedTheme.density as ThemeDensity) ?? DEFAULT_MOBILE_THEME_PREFS.density,
              syncWithWeb:
                typeof storedTheme.syncWithWeb === 'boolean'
                  ? storedTheme.syncWithWeb
                  : DEFAULT_MOBILE_THEME_PREFS.syncWithWeb,
            }
          : {}),
      };

      const validActive =
        profiles.find((p) => p.tenantId === storedActiveId)?.tenantId ??
        profiles[0]?.tenantId ??
        null;

      if (validActive !== storedActiveId) {
        await saveActiveTenantId(validActive);
      }

      // Initialize SQLite immediately for <300ms local-first boot
      const db = await getDatabase();
      let counts = { pending: 0, failed: 0, conflict: 0, total: 0 };
      let lastSyncedAt: string | null = null;
      if (validActive) {
        counts = await getOutboxCounts(db, validActive);
        lastSyncedAt = await getLastSyncTimestamp(db, validActive, 'orders');
      }

      set({
        isInitialized: true,
        deviceId,
        profiles,
        activeTenantId: validActive,
        biometricLockEnabled: biometricEnabled,
        isAppLocked: Boolean(biometricEnabled && validActive),
        notificationPrefs: notifPrefs,
        themePrefs: mergedTheme,
        outboxCounts: counts,
        lastSyncedAt,
      });
    } catch (err) {
      console.error('[Session] Initialization error:', err);
      set({ isInitialized: true });
    }
  },

  addOrUpdateStore: async (profile, token) => {
    await saveStoreToken(profile.tenantId, token);
    const existing = get().profiles.filter((p) => p.tenantId !== profile.tenantId);
    const nextProfiles = [{ ...profile, reauthRequired: false }, ...existing];
    await saveStoreProfiles(nextProfiles);

    const prevPrefs = get().notificationPrefs;
    if (!prevPrefs[profile.tenantId]) {
      const nextPrefs = { ...prevPrefs, [profile.tenantId]: DEFAULT_NOTIF_PREFS };
      await saveNotificationPrefs(nextPrefs);
      set({ notificationPrefs: nextPrefs });
    }

    set({ profiles: nextProfiles });
    await get().switchStoreAtomically(profile.tenantId);
  },

  /**
   * Atomic Store-Switch Protocol:
   * 1. Fence & abort outgoing store sync
   * 2. Purge TanStack Query cache & transient state
   * 3. Commit new active_tenant_id to SecureStore
   * 4. Re-hydrate counts/cursor from SQLite WHERE store_id = ? and resume sync
   */
  switchStoreAtomically: async (targetTenantId) => {
    const target = get().profiles.find((p) => p.tenantId === targetTenantId);
    if (!target) return;

    set({ isSwitchingStore: true, lastSyncError: null });
    try {
      if (activeSyncAbort) {
        activeSyncAbort.abort();
        activeSyncAbort = null;
      }

      appQueryClient.cancelQueries();
      appQueryClient.clear();

      await saveActiveTenantId(targetTenantId);

      const db = await getDatabase();
      const [counts, lastSyncedAt] = await Promise.all([
        getOutboxCounts(db, targetTenantId),
        getLastSyncTimestamp(db, targetTenantId, 'orders'),
      ]);

      set((s) => ({
        activeTenantId: targetTenantId,
        isSwitchingStore: false,
        outboxCounts: counts,
        lastSyncedAt,
        syncRevision: s.syncRevision + 1,
      }));

      // Kick off background replay + delta sync for the new store
      void get().triggerSyncNow();
    } catch (err) {
      set({ isSwitchingStore: false });
      throw err;
    }
  },

  removeStore: async (tenantId) => {
    await deleteStoreToken(tenantId);
    const remaining = get().profiles.filter((p) => p.tenantId !== tenantId);
    await saveStoreProfiles(remaining);

    const nextActive =
      get().activeTenantId === tenantId ? remaining[0]?.tenantId ?? null : get().activeTenantId;
    await saveActiveTenantId(nextActive);
    appQueryClient.clear();

    set((s) => ({
      profiles: remaining,
      activeTenantId: nextActive,
      syncRevision: s.syncRevision + 1,
    }));
  },

  markStoreReauthRequired: async (tenantId) => {
    const updated = get().profiles.map((p) =>
      p.tenantId === tenantId ? { ...p, reauthRequired: true } : p
    );
    await saveStoreProfiles(updated);
    set({ profiles: updated });
  },

  setBiometricLockEnabled: async (enabled) => {
    await saveBiometricLockEnabled(enabled);
    set({ biometricLockEnabled: enabled, isAppLocked: false });
  },

  setAppLocked: (locked) => set({ isAppLocked: locked }),
  setPrivacyShieldVisible: (visible) => set({ privacyShieldVisible: visible }),
  setOnline: (online) => set({ isOnline: online }),

  updateNotificationPrefs: async (tenantId, partial) => {
    const current = get().notificationPrefs[tenantId] ?? DEFAULT_NOTIF_PREFS;
    const nextMap = {
      ...get().notificationPrefs,
      [tenantId]: { ...current, ...partial },
    };
    await saveNotificationPrefs(nextMap);
    set({ notificationPrefs: nextMap });
  },

  refreshOutboxCounts: async () => {
    const activeId = get().activeTenantId;
    if (!activeId) return;
    const db = await getDatabase();
    const counts = await getOutboxCounts(db, activeId);
    set((s) => ({ outboxCounts: counts, syncRevision: s.syncRevision + 1 }));
  },

  bumpSyncRevision: () => set((s) => ({ syncRevision: s.syncRevision + 1 })),

  triggerSyncNow: async (options = {}) => {
    const profile = get().getActiveProfile();
    if (!profile || profile.reauthRequired || get().isSwitchingStore || !get().isOnline) {
      return;
    }

    if (activeSyncAbort) {
      activeSyncAbort.abort();
    }
    const controller = new AbortController();
    activeSyncAbort = controller;

    set({ isSyncing: true, lastSyncError: null });
    try {
      const db = await getDatabase();

      // Step 1: Flush offline mutations FIFO first
      const replay = await replayOutboxForStore(db, profile);
      if (replay.stoppedOnAuth) {
        await get().markStoreReauthRequired(profile.tenantId);
      }

      // Step 2: Pull incremental deltas + live RBAC permissions unless replayOnly
      if (!options.replayOnly && !controller.signal.aborted && get().activeTenantId === profile.tenantId) {
        const [, freshAuth] = await Promise.all([
          runDeltaSyncForStore(db, profile, controller.signal),
          fetchCurrentUserPermissions(profile),
        ]);
        if (freshAuth && get().activeTenantId === profile.tenantId) {
          const updatedProfiles = get().profiles.map((p) =>
            p.tenantId === profile.tenantId
              ? { ...p, role: freshAuth.role, permissions: freshAuth.permissions, user: freshAuth.user ?? p.user }
              : p
          );
          await saveStoreProfiles(updatedProfiles);
          set({ profiles: updatedProfiles });
        }
      }

      if (get().activeTenantId === profile.tenantId) {
        const [counts, lastSyncedAt] = await Promise.all([
          getOutboxCounts(db, profile.tenantId),
          getLastSyncTimestamp(db, profile.tenantId, 'orders'),
        ]);
        set((s) => ({
          outboxCounts: counts,
          lastSyncedAt,
          syncRevision: s.syncRevision + 1,
        }));
      }
    } catch (err) {
      if (get().activeTenantId === profile.tenantId) {
        const msg = err instanceof Error ? err.message : 'Sync failed';
        set({ lastSyncError: msg });
      }
    } finally {
      if (activeSyncAbort === controller) {
        activeSyncAbort = null;
      }
      set({ isSyncing: false });
    }
  },

  updateThemePrefs: async (patch, options = {}) => {
    const next = { ...get().themePrefs, ...patch };
    set({ themePrefs: next });
    await saveThemePrefs(next as unknown as Record<string, unknown>);
    if (!options.skipRemote && next.syncWithWeb) {
      const profile = get().getActiveProfile();
      if (profile) {
        void updateUserThemePreferences(profile, {
          mode: next.mode,
          palette: next.palette,
          radius: next.radius,
          density: next.density,
        }).catch(() => {
          // Offline-safe: local SecureStore already saved
        });
      }
    }
  },

  syncThemeFromWeb: async () => {
    const profile = get().getActiveProfile();
    if (!profile) return;
    try {
      const remote = await fetchUserThemePreferences(profile);
      if (remote && typeof remote === 'object') {
        const current = get().themePrefs;
        const next: MobileThemePrefs = {
          ...current,
          mode: (remote.mode as ThemeMode) ?? current.mode,
          palette: (remote.palette as BentoPaletteId) ?? current.palette,
          radius: (remote.radius as ThemeRadius) ?? current.radius,
          density: (remote.density as ThemeDensity) ?? current.density,
        };
        set({ themePrefs: next });
        await saveThemePrefs(next as unknown as Record<string, unknown>);
      }
    } catch {
      // keep silent when offline
    }
  },
}));

// Wire API client interceptor to live Zustand session state
bindApiSessionProvider(() => {
  const state = useSessionStore.getState();
  return {
    activeTenantId: state.activeTenantId,
    activeProfile: state.getActiveProfile(),
    onUnauthorized: (tenantId) => {
      void state.markStoreReauthRequired(tenantId);
    },
  };
});
