import { Redirect } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { TyroOrbitMark, TyroWordmark } from '@/components/TyroBrandMark';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';

export default function IndexGate() {
  const palette = useThemePalette();
  const isInitialized = useSessionStore((s) => s.isInitialized);
  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const profiles = useSessionStore((s) => s.profiles);

  if (!isInitialized) {
    return (
      <View style={[styles.center, { backgroundColor: '#0A0A0A' }]}>
        <TyroOrbitMark
          size={78}
          planetColor="#FFFFFF"
          orbitColor="#FFFFFF"
          dotColor="#FF4D00"
          ringColor="#0A0A0A"
        />
        <TyroWordmark color="#FFFFFF" mutedColor="#A3A3A3" size="sm" />
        <ActivityIndicator size="small" color={palette.accent} style={styles.spinner} />
      </View>
    );
  }

  const activeProfile = profiles.find((p) => p.tenantId === activeTenantId);
  if (activeProfile && !activeProfile.reauthRequired) {
    return <Redirect href="/(tabs)" />;
  }

  return <Redirect href="/(auth)/connect" />;
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 14,
  },
  spinner: {
    marginTop: 10,
  },
});
