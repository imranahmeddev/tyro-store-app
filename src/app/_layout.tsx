import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { QueryClientProvider } from '@tanstack/react-query';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { useColorScheme } from 'react-native';
import { AppErrorBoundary } from '@/components/AppErrorBoundary';
import { AppUpdateModal } from '@/components/AppUpdateModal';
import { BiometricPrivacyGate } from '@/components/BiometricPrivacyGate';
import { useNetworkAndLifecycleSync } from '@/hooks/useNetworkSync';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { AppUpdateInfo, checkForAppUpdate } from '@/services/appUpdateService';
import { appQueryClient, useSessionStore } from '@/state/sessionStore';

void SplashScreen.preventAutoHideAsync().catch(() => {});

function RootShell() {
  const colorScheme = useColorScheme();
  const isInitialized = useSessionStore((s) => s.isInitialized);
  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const profiles = useSessionStore((s) => s.profiles);
  const initialize = useSessionStore((s) => s.initialize);
  const [pendingUpdate, setPendingUpdate] = useState<AppUpdateInfo | null>(null);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    if (isInitialized) {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [isInitialized]);

  useEffect(() => {
    if (!isInitialized) return;
    const activeProfile = profiles.find((p) => p.tenantId === activeTenantId) ?? null;
    let cancelled = false;
    const timer = setTimeout(() => {
      void checkForAppUpdate({
        activeStoreBaseUrl: activeProfile?.baseUrl,
        ignoreDismissed: false,
      }).then((found) => {
        if (!cancelled && found) {
          setPendingUpdate(found);
        }
      });
    }, 1500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isInitialized, activeTenantId, profiles]);

  useNetworkAndLifecycleSync();
  usePushNotifications(isInitialized);

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="orders/[id]" options={{ presentation: 'card' }} />
        <Stack.Screen name="orders/abandoned" options={{ presentation: 'card' }} />
        <Stack.Screen name="products/[id]" options={{ presentation: 'card' }} />
        <Stack.Screen name="scanner" options={{ presentation: 'fullScreenModal' }} />
        <Stack.Screen name="sync-inspector" options={{ presentation: 'card' }} />
      </Stack>
      <BiometricPrivacyGate />
      <AppUpdateModal update={pendingUpdate} onClose={() => setPendingUpdate(null)} />
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <AppErrorBoundary>
      <QueryClientProvider client={appQueryClient}>
        <RootShell />
      </QueryClientProvider>
    </AppErrorBoundary>
  );
}
