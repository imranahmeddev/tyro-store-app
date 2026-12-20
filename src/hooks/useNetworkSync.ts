import NetInfo from '@react-native-community/netinfo';
import { useEffect, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { useSessionStore } from '@/state/sessionStore';

const BIOMETRIC_GRACE_MS = 30000;

/**
 * Coordinates NetInfo auto-replay, AppState foreground sync,
 * OS task-switcher privacy shield, and biometric re-lock timeout.
 */
export function useNetworkAndLifecycleSync(): void {
  const isInitialized = useSessionStore((s) => s.isInitialized);
  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const wasOnlineRef = useRef<boolean>(true);
  const backgroundedAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isInitialized) return;

    const unsubscribeNet = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      const store = useSessionStore.getState();
      store.setOnline(online);

      if (online && !wasOnlineRef.current && store.activeTenantId) {
        void store.triggerSyncNow();
      }
      wasOnlineRef.current = online;
    });

    const handleAppState = (nextState: AppStateStatus) => {
      const store = useSessionStore.getState();

      if (nextState === 'inactive' || nextState === 'background') {
        store.setPrivacyShieldVisible(true);
        if (nextState === 'background' && backgroundedAtRef.current === null) {
          backgroundedAtRef.current = Date.now();
        }
        return;
      }

      if (nextState === 'active') {
        store.setPrivacyShieldVisible(false);
        const bgAt = backgroundedAtRef.current;
        backgroundedAtRef.current = null;

        if (
          bgAt !== null &&
          store.biometricLockEnabled &&
          store.activeTenantId &&
          Date.now() - bgAt > BIOMETRIC_GRACE_MS
        ) {
          store.setAppLocked(true);
        }

        if (store.activeTenantId && store.isOnline) {
          void store.triggerSyncNow();
        }
      }
    };

    const appStateSub = AppState.addEventListener('change', handleAppState);

    return () => {
      unsubscribeNet();
      appStateSub.remove();
    };
  }, [isInitialized, activeTenantId]);
}
