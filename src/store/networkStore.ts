import { create } from 'zustand';
import NetInfo from '@react-native-community/netinfo';
import { getPendingSyncCount } from '../db/sqliteEngine';

interface NetworkState {
  isOffline: boolean;
  pendingSyncCount: number;
  isSyncing: boolean;
  lastSyncedAt: number | null;
  setOffline: (offline: boolean) => void;
  refreshPendingCount: (storeId?: string) => void;
  setSyncing: (syncing: boolean) => void;
  markSynced: () => void;
  initNetworkListener: (onReconnect?: () => void) => () => void;
}

export const useNetworkStore = create<NetworkState>((set, get) => ({
  isOffline: false,
  pendingSyncCount: 0,
  isSyncing: false,
  lastSyncedAt: null,

  setOffline: (offline) => set({ isOffline: offline }),

  refreshPendingCount: (storeId) => {
    set({ pendingSyncCount: getPendingSyncCount(storeId) });
  },

  setSyncing: (syncing) => set({ isSyncing: syncing }),

  markSynced: () => set({ lastSyncedAt: Date.now() }),

  initNetworkListener: (onReconnect) => {
    NetInfo.fetch()
      .then((state) => {
        const offline = state.isConnected === false || state.isInternetReachable === false;
        set({ isOffline: offline });
      })
      .catch(() => {});

    const unsubscribe = NetInfo.addEventListener((state) => {
      const wasOffline = get().isOffline;
      const nowOffline = state.isConnected === false || state.isInternetReachable === false;
      set({ isOffline: nowOffline });

      if (wasOffline && !nowOffline && onReconnect) {
        onReconnect();
      }
    });

    return unsubscribe;
  },
}));
