import { CameraView, useCameraPermissions } from 'expo-camera';
import Constants from 'expo-constants';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, KeyRound, QrCode } from 'lucide-react-native';
import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { loginWithCredentials, pairWithQRCode } from '@/api/client';
import { TyroOrbitMark, TyroWordmark } from '@/components/TyroBrandMark';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';

export default function ConnectStoreScreen() {
  const palette = useThemePalette();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const addOrUpdateStore = useSessionStore((s) => s.addOrUpdateStore);

  const [tab, setTab] = useState<'qr' | 'credentials'>('credentials');
  const [baseUrl, setBaseUrl] = useState('https://');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [storeIdInput, setStoreIdInput] = useState('1');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [permission, requestPermission] = useCameraPermissions();
  const scanLockRef = useRef(false);

  const deviceName = Constants.deviceName || `${Platform.OS.toUpperCase()} Merchant Device`;

  const handleCredentialConnect = async () => {
    if (loading) return;
    setErrorMsg(null);
    if (!baseUrl.trim() || !email.trim() || !password) {
      setErrorMsg('Please enter your Store URL, staff email, and password.');
      return;
    }

    setLoading(true);
    try {
      const storeId = Math.max(1, Number(storeIdInput) || 1);
      const { token, profile } = await loginWithCredentials({
        baseUrl: baseUrl.trim(),
        email: email.trim(),
        password,
        deviceName,
        storeId,
      });
      await addOrUpdateStore(profile, token);
      router.replace('/(tabs)');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to connect. Check URL and credentials.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleBarCodeScanned = async ({ data }: { data: string }) => {
    if (scanLockRef.current || loading) return;
    scanLockRef.current = true;
    setLoading(true);
    setErrorMsg(null);

    try {
      const { token, profile } = await pairWithQRCode(data, deviceName);
      await addOrUpdateStore(profile, token);
      router.replace('/(tabs)');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'QR pairing failed.';
      setErrorMsg(msg);
      setTimeout(() => {
        scanLockRef.current = false;
      }, 1500);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {mode === 'add' ? (
            <Pressable onPress={() => router.back()} style={styles.backBtn}>
              <ArrowLeft size={20} color={palette.text} />
              <Text style={[styles.backText, { color: palette.text }]}>Back to Hub</Text>
            </Pressable>
          ) : null}

          <View style={styles.hero}>
            <View style={[styles.logoBox, { backgroundColor: '#0A0A0A' }]}>
              <TyroOrbitMark
                size={52}
                planetColor="#FFFFFF"
                orbitColor="#FFFFFF"
                dotColor="#FF4D00"
                ringColor="#0A0A0A"
              />
            </View>
            <TyroWordmark color={palette.text} mutedColor={palette.textMuted} size="sm" />
            <Text style={[styles.title, { color: palette.text }]}>Connect Your Store</Text>
            <Text style={[styles.subtitle, { color: palette.textMuted }]}>
              One app. Everything revolves around it — pair via Admin QR Code or staff login.
            </Text>
          </View>

          <View style={[styles.segment, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Pressable
              onPress={() => {
                setErrorMsg(null);
                setTab('credentials');
              }}
              style={[
                styles.segBtn,
                tab === 'credentials' && { backgroundColor: palette.primary },
              ]}
            >
              <KeyRound
                size={16}
                color={tab === 'credentials' ? palette.primaryText : palette.textMuted}
              />
              <Text
                style={[
                  styles.segText,
                  { color: tab === 'credentials' ? palette.primaryText : palette.textMuted },
                ]}
              >
                URL & Login
              </Text>
            </Pressable>

            <Pressable
              onPress={async () => {
                setErrorMsg(null);
                if (!permission?.granted) {
                  await requestPermission();
                }
                setTab('qr');
              }}
              style={[styles.segBtn, tab === 'qr' && { backgroundColor: palette.primary }]}
            >
              <QrCode size={16} color={tab === 'qr' ? palette.primaryText : palette.textMuted} />
              <Text
                style={[
                  styles.segText,
                  { color: tab === 'qr' ? palette.primaryText : palette.textMuted },
                ]}
              >
                Scan Admin QR
              </Text>
            </Pressable>
          </View>

          {errorMsg ? (
            <View style={[styles.errorBox, { backgroundColor: palette.dangerSoft, borderColor: palette.danger }]}>
              <Text style={[styles.errorText, { color: palette.danger }]}>{errorMsg}</Text>
            </View>
          ) : null}

          {tab === 'credentials' ? (
            <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <Text style={[styles.label, { color: palette.textMuted }]}>Store Base URL</Text>
              <TextInput
                value={baseUrl}
                onChangeText={setBaseUrl}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                placeholder="https://yourstore.com"
                placeholderTextColor={palette.textMuted}
                style={[styles.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.surfaceElevated }]}
              />

              <Text style={[styles.label, { color: palette.textMuted }]}>Staff Email</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="manager@yourstore.com"
                placeholderTextColor={palette.textMuted}
                style={[styles.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.surfaceElevated }]}
              />

              <Text style={[styles.label, { color: palette.textMuted }]}>Password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                placeholder="••••••••"
                placeholderTextColor={palette.textMuted}
                style={[styles.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.surfaceElevated }]}
              />

              <Text style={[styles.label, { color: palette.textMuted }]}>Store ID (Default: 1)</Text>
              <TextInput
                value={storeIdInput}
                onChangeText={setStoreIdInput}
                keyboardType="number-pad"
                placeholder="1"
                placeholderTextColor={palette.textMuted}
                style={[styles.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.surfaceElevated }]}
              />

              <Pressable
                onPress={() => void handleCredentialConnect()}
                disabled={loading}
                style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Connect Store Securely</Text>
                )}
              </Pressable>
            </View>
          ) : (
            <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              {!permission?.granted ? (
                <View style={styles.permBox}>
                  <Text style={[styles.permText, { color: palette.textMuted }]}>
                    Camera access is needed to scan your store&apos;s pairing QR code.
                  </Text>
                  <Pressable
                    onPress={() => void requestPermission()}
                    style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
                  >
                    <Text style={styles.primaryBtnText}>Grant Camera Permission</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.cameraWrap}>
                  <CameraView
                    style={styles.camera}
                    barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                    onBarcodeScanned={loading ? undefined : handleBarCodeScanned}
                  />
                  {loading ? (
                    <View style={styles.cameraOverlay}>
                      <ActivityIndicator size="large" color="#FFFFFF" />
                      <Text style={styles.cameraHint}>Exchanging QR token...</Text>
                    </View>
                  ) : (
                    <Text style={[styles.qrCaption, { color: palette.textMuted }]}>
                      Point camera at Admin → Mobile Connect QR Code (valid for 5 minutes)
                    </Text>
                  )}
                </View>
              )}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scroll: { padding: 20, gap: 16 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  backText: { fontSize: 15, fontWeight: '600' },
  hero: { alignItems: 'center', gap: 8, marginTop: 8 },
  logoBox: {
    width: 64,
    height: 64,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: { fontSize: 22, fontWeight: '800' },
  subtitle: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  segment: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    gap: 6,
  },
  segBtn: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 8,
    gap: 6,
  },
  segText: { fontSize: 14, fontWeight: '700' },
  errorBox: { borderRadius: 10, borderWidth: 1, padding: 12 },
  errorText: { fontSize: 13, fontWeight: '600' },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 10 },
  label: { fontSize: 12, fontWeight: '700', marginTop: 4 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
  },
  primaryBtn: {
    marginTop: 8,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  permBox: { paddingVertical: 20, gap: 12 },
  permText: { fontSize: 14, textAlign: 'center' },
  cameraWrap: { gap: 10, alignItems: 'center' },
  camera: { width: '100%', height: 280, borderRadius: 12, overflow: 'hidden' },
  cameraOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 12,
    gap: 8,
  },
  cameraHint: { color: '#FFFFFF', fontWeight: '700' },
  qrCaption: { fontSize: 12, textAlign: 'center' },
});
