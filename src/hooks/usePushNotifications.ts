import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { registerExpoPushToken } from '@/api/client';
import { playOrderAlertSound } from '@/services/soundService';
import { useSessionStore } from '@/state/sessionStore';

interface NotificationPayloadData {
  store_id?: number | string;
  order_id?: number | string;
  screen?: string;
  type?: string;
}

/**
 * Initializes expo-notifications lazily after root layout & session hydration.
 * Configures custom 'woo_commerce_order.mp3' Android channels and handles
 * foreground, background tap, and cold-start deep links with strict store_id switching.
 */
export function usePushNotifications(navigationReady: boolean): void {
  const isInitialized = useSessionStore((s) => s.isInitialized);
  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const profiles = useSessionStore((s) => s.profiles);
  const handledInitialRef = useRef(false);

  useEffect(() => {
    if (Platform.OS === 'web' || !isInitialized || !navigationReady || !activeTenantId) {
      return;
    }

    const activeProfile = profiles.find((p) => p.tenantId === activeTenantId);
    if (!activeProfile) return;

    let cancelled = false;
    let receivedSub: { remove: () => void } | null = null;
    let responseSub: { remove: () => void } | null = null;

    const navigateFromNotification = async (data: NotificationPayloadData | undefined) => {
      if (!data) return;
      const orderId = data.order_id ? Number(data.order_id) : NaN;
      const targetServerStoreId = data.store_id ? Number(data.store_id) : NaN;

      const store = useSessionStore.getState();
      if (Number.isFinite(targetServerStoreId)) {
        const current = store.getActiveProfile();
        if (!current || current.serverStoreId !== targetServerStoreId) {
          const matchingProfile = store.profiles.find(
            (p) => p.serverStoreId === targetServerStoreId
          );
          if (!matchingProfile) {
            return;
          }
          await store.switchStoreAtomically(matchingProfile.tenantId);
        }
      }

      if (Number.isFinite(orderId) && orderId > 0) {
        router.push({ pathname: '/orders/[id]', params: { id: String(orderId) } });
      }
    };

    const setup = async () => {
      try {
        const Notifications = await import('expo-notifications');
        const Device = await import('expo-device');

        Notifications.setNotificationHandler({
          handleNotification: async () => {
            const prefs = useSessionStore.getState().notificationPrefs[activeProfile.tenantId];
            const allowSound = prefs?.newOrderChime ?? true;
            return {
              shouldShowAlert: true,
              shouldPlaySound: allowSound,
              shouldSetBadge: true,
              shouldShowBanner: true,
              shouldShowList: true,
            };
          },
        });

        if (Platform.OS === 'android') {
          const channelConfig = {
            importance: Notifications.AndroidImportance.MAX,
            vibrationPattern: [0, 300, 200, 300],
            lightColor: '#FF4D00',
            sound: 'woo_commerce_order.mp3',
            enableLights: true,
            enableVibrate: true,
          };

          try {
            await Notifications.setNotificationChannelAsync('order-alerts', {
              name: 'New Order Alerts',
              ...channelConfig,
            });
            await Notifications.setNotificationChannelAsync('woocommerce-order-alerts', {
              name: 'Order Chime Alerts',
              ...channelConfig,
            });
          } catch {
            await Notifications.setNotificationChannelAsync('order-alerts', {
              name: 'New Order Alerts',
              importance: Notifications.AndroidImportance.MAX,
              sound: 'default',
            });
          }
        }

        if (Device.isDevice) {
          const { status: existingStatus } = await Notifications.getPermissionsAsync();
          let finalStatus = existingStatus;
          if (existingStatus !== 'granted') {
            const req = await Notifications.requestPermissionsAsync();
            finalStatus = req.status;
          }

          if (finalStatus === 'granted' && !cancelled) {
            const projectId =
              Constants.expoConfig?.extra?.eas?.projectId ??
              Constants.easConfig?.projectId;
            const tokenRes = await Notifications.getExpoPushTokenAsync(
              projectId ? { projectId } : undefined
            );
            if (tokenRes.data && !cancelled) {
              await registerExpoPushToken(
                activeProfile,
                tokenRes.data,
                Platform.OS === 'ios' ? 'ios' : 'android'
              ).catch(() => {});
            }
          }
        }

        if (cancelled) return;

        // Foreground notification received -> play custom chime (if enabled) & trigger delta sync
        receivedSub = Notifications.addNotificationReceivedListener((notif) => {
          const data = notif.request.content.data as NotificationPayloadData | undefined;
          const prefs = useSessionStore.getState().notificationPrefs[activeProfile.tenantId];
          if (prefs?.enabled !== false && prefs?.newOrderChime !== false) {
            if (!data?.type || data.type === 'new_order' || data.order_id) {
              void playOrderAlertSound();
            }
          }
          void useSessionStore.getState().triggerSyncNow();
        });

        // Background tap
        responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
          const data = response.notification.request.content.data as NotificationPayloadData;
          void navigateFromNotification(data);
        });

        // Cold start check
        if (!handledInitialRef.current) {
          handledInitialRef.current = true;
          const lastResponse = await Notifications.getLastNotificationResponseAsync();
          if (lastResponse && !cancelled) {
            const data = lastResponse.notification.request.content.data as NotificationPayloadData;
            await navigateFromNotification(data);
          }
        }
      } catch (err) {
        console.warn('[PushNotifications] Setup note:', err);
      }
    };

    const timer = setTimeout(() => {
      void setup();
    }, 800);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      receivedSub?.remove();
      responseSub?.remove();
    };
  }, [isInitialized, navigationReady, activeTenantId, profiles]);
}
