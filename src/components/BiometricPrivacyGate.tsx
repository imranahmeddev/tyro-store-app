import * as LocalAuthentication from 'expo-local-authentication';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TyroOrbitMark, TyroWordmark } from '@/components/TyroBrandMark';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';

export function BiometricPrivacyGate(): React.ReactNode {
  const palette = useThemePalette();
  const isAppLocked = useSessionStore((s) => s.isAppLocked);
  const privacyShieldVisible = useSessionStore((s) => s.privacyShieldVisible);
  const setAppLocked = useSessionStore((s) => s.setAppLocked);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [authenticating, setAuthenticating] = useState(false);

  const attemptUnlock = useCallback(async () => {
    if (authenticating) return;
    setAuthenticating(true);
    setErrorMsg(null);
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware && !isEnrolled) {
        setAppLocked(false);
        return;
      }

      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock TYRO Store Manager',
        cancelLabel: 'Cancel',
        disableDeviceFallback: false,
      });

      if (result.success) {
        setAppLocked(false);
      } else {
        setErrorMsg('Authentication cancelled or failed. Tap Unlock to retry.');
      }
    } catch {
      setErrorMsg('Biometric check unavailable. Tap Unlock to try device passcode.');
    } finally {
      setAuthenticating(false);
    }
  }, [authenticating, setAppLocked]);

  useEffect(() => {
    if (!isAppLocked || privacyShieldVisible) return;
    const timer = setTimeout(() => {
      void attemptUnlock();
    }, 0);
    return () => clearTimeout(timer);
  }, [isAppLocked, privacyShieldVisible, attemptUnlock]);

  if (!privacyShieldVisible && !isAppLocked) {
    return null;
  }

  return (
    <View style={[styles.overlay, { backgroundColor: palette.background }]}>
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View style={[styles.iconCircle, { backgroundColor: palette.primarySoft }]}>
          <TyroOrbitMark
            size={48}
            planetColor={palette.text}
            orbitColor={palette.text}
            dotColor={palette.accent}
            ringColor={palette.primarySoft}
          />
        </View>
        <TyroWordmark color={palette.text} mutedColor={palette.textMuted} size="sm" />
        <Text style={[styles.title, { color: palette.text }]}>
          {isAppLocked ? 'Store Vault Locked' : 'Privacy Shield Active'}
        </Text>
        <Text style={[styles.subtitle, { color: palette.textMuted }]}>
          {isAppLocked
            ? 'Verify with Face ID, Fingerprint, or device passcode to access merchant data.'
            : 'Store telemetry hidden while app is inactive.'}
        </Text>
        {errorMsg ? (
          <Text style={[styles.error, { color: palette.danger }]}>{errorMsg}</Text>
        ) : null}
        {isAppLocked ? (
          <Pressable
            onPress={attemptUnlock}
            style={[styles.button, { backgroundColor: palette.primary }]}
          >
            <Text style={[styles.buttonText, { color: palette.primaryText }]}>
              {authenticating ? 'Verifying...' : 'Unlock Vault'}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 9999,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 18,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 10,
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 4,
  },
  subtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  error: {
    fontSize: 13,
    textAlign: 'center',
  },
  button: {
    width: '100%',
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
