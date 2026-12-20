import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TouchableWithoutFeedback,
  Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import axios from 'axios';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import {
  Store,
  Mail,
  Lock,
  ShieldCheck,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  Eye,
  EyeOff,
  QrCode,
  KeyRound,
} from 'lucide-react-native';
import { useAuthStore } from '../src/store/authStore';
import { useThemeStore } from '../src/store/themeStore';
import { TyroOrbitMark, TyroWordmark } from '../src/components/TyroBrandMark';

export default function LoginScreen() {
  const router = useRouter();
  const addStore = useAuthStore((s) => s.addStore);
  const colors = useThemeStore((s) => s.colors);

  const [storeUrl, setStoreUrl] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showLoginForm, setShowLoginForm] = useState(false);
  const [authTab, setAuthTab] = useState<'credentials' | 'qr'>('credentials');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const qrLockRef = useRef(false);

  const deviceName =
    Constants.deviceName ||
    `${Platform.OS.toUpperCase()}-${Platform.Version || 'Device'}`;

  const formatUrl = (input: string): string => {
    let clean = input.trim().replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(clean)) {
      clean = `https://${clean}`;
    }
    const isDev = typeof __DEV__ !== 'undefined' && __DEV__;
    if (/^http:\/\//i.test(clean) && !isDev) {
      throw new Error('Insecure HTTP URLs are blocked in production. Please use HTTPS.');
    }
    return clean;
  };

  const openAuthMode = async (tab: 'credentials' | 'qr') => {
    setErrorMessage(null);
    setAuthTab(tab);
    setShowLoginForm(true);
    if (tab === 'qr' && !cameraPermission?.granted) {
      await requestCameraPermission().catch(() => {});
    }
  };

  const handleLogin = async () => {
    setErrorMessage(null);

    if (!storeUrl.trim()) {
      setErrorMessage('Please enter your Store URL.');
      return;
    }
    if (!email.trim()) {
      setErrorMessage('Please enter your email.');
      return;
    }
    if (!password) {
      setErrorMessage('Please enter your password.');
      return;
    }

    setIsSubmitting(true);

    try {
      const targetBaseUrl = formatUrl(storeUrl);
      // 1. Authenticate and obtain Sanctum Bearer token
      const tokenResponse = await axios.post(
        `${targetBaseUrl}/api/v1/auth/token`,
        {
          email: email.trim(),
          password,
          device_name: deviceName,
        },
        {
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          timeout: 15000,
        }
      );

      const { access_token, user } = tokenResponse.data;

      // 2. Fetch Store Metadata
      let storeName = 'Tyro Store';
      let currency = '৳';
      let logo: string | null = null;

      try {
        const infoResponse = await axios.get(`${targetBaseUrl}/api/v1/store-info`, {
          headers: { Accept: 'application/json' },
          timeout: 8000,
        });

        if (infoResponse.data) {
          storeName = infoResponse.data.store_name || storeName;
          currency = infoResponse.data.currency || currency;
          logo = infoResponse.data.logo || null;
        }
      } catch {}

      // 3. Persist into multi-store Zustand auth store + SecureStore
      await addStore({
        store_name: storeName,
        store_url: targetBaseUrl,
        access_token,
        currency,
        logo,
        user_info: user,
      });

      // 4. Navigate to main tab dashboard
      router.replace('/(tabs)/dashboard');
    } catch (err: any) {
      let message = 'Connection failed. Please check the Store URL and credentials.';
      if (err.response?.data?.message) {
        message = err.response.data.message;
      } else if (err.message) {
        message = err.message;
      }
      setErrorMessage(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQrScanned = async ({ data }: { data: string }) => {
    if (qrLockRef.current || isSubmitting) return;
    qrLockRef.current = true;
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      let parsed: any;
      try {
        parsed = JSON.parse(data);
      } catch {
        throw new Error('Invalid QR code format. Please scan the Pair QR code from Admin Panel.');
      }

      const pairingToken = typeof parsed?.pairing_token === 'string' ? parsed.pairing_token.trim() : '';
      const rawBaseUrl = typeof parsed?.base_url === 'string' ? parsed.base_url.trim() : '';
      if (!pairingToken || !rawBaseUrl) {
        throw new Error('Incomplete QR pairing data. Generate a fresh QR code in Admin.');
      }

      if (parsed?.expires_at) {
        const expMs = new Date(parsed.expires_at).getTime();
        if (!Number.isNaN(expMs) && expMs <= Date.now()) {
          throw new Error('This QR code has expired. Please generate a new Pair QR in Admin.');
        }
      }

      const targetBaseUrl = formatUrl(rawBaseUrl);
      const res = await axios.post(
        `${targetBaseUrl}/api/v1/mobile/auth/qr-exchange`,
        {
          pairing_token: pairingToken,
          device_name: deviceName,
        },
        {
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          timeout: 15000,
        }
      );

      const payload = res.data || {};
      const accessToken = payload.token || payload.access_token;
      if (!accessToken || !payload.user) {
        throw new Error('Invalid server response during QR pairing.');
      }

      const storeName = payload.store_name || parsed.store_name || 'Tyro Store';
      const storeUrlFinal = formatUrl(payload.store_url || targetBaseUrl);
      const currencyRaw = parsed.currency || 'BDT';
      const currencySymbol = currencyRaw === 'USD' ? '$' : '৳';

      await addStore({
        store_name: storeName,
        store_url: storeUrlFinal,
        access_token: accessToken,
        currency: currencySymbol,
        logo: null,
        user_info: {
          ...payload.user,
          permissions: Array.isArray(payload.user.permissions) ? payload.user.permissions : [],
          is_super_admin: String(payload.user.role || '').toLowerCase() === 'admin',
        },
      });

      router.replace('/(tabs)/dashboard');
    } catch (err: any) {
      const msg =
        err?.response?.data?.error ||
        err?.response?.data?.message ||
        err?.message ||
        'QR pairing failed. Please try again.';
      setErrorMessage(msg);
      setTimeout(() => {
        qrLockRef.current = false;
      }, 1500);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
          >
            {/* Official TYRO Orbit Vector Branding Header */}
            <View style={styles.header}>
              <View style={styles.orbitBadge}>
                <TyroOrbitMark
                  size={56}
                  planetColor="#FFFFFF"
                  orbitColor="#FFFFFF"
                  dotColor="#FF4D00"
                  ringColor="#0A0A0A"
                  strokeWidth={4.5}
                />
              </View>
              <TyroWordmark color={colors.text} mutedColor={colors.textSecondary} size="lg" />
              <Text style={[styles.brandSubtitle, { color: colors.textSecondary }]}>
                One app. Everything revolves around it.
              </Text>
            </View>

            {!showLoginForm ? (
              <View style={[styles.formCard, { backgroundColor: colors.surface, borderColor: colors.border, gap: 12 }]}>
                <View style={{ gap: 8 }}>
                  <View style={[styles.deviceBadge, { backgroundColor: colors.subtle, justifyContent: 'flex-start' }]}>
                    <ShieldCheck size={15} color="#FF4D00" />
                    <Text style={[styles.deviceText, { color: colors.text }]}>Real-Time Order Alerts &amp; Fraud Guard</Text>
                  </View>
                  <View style={[styles.deviceBadge, { backgroundColor: colors.subtle, justifyContent: 'flex-start' }]}>
                    <Store size={15} color="#0D9488" />
                    <Text style={[styles.deviceText, { color: colors.text }]}>1-Tap Courier Dispatch &amp; Thermal Print</Text>
                  </View>
                  <View style={[styles.deviceBadge, { backgroundColor: colors.subtle, justifyContent: 'flex-start' }]}>
                    <Lock size={15} color={colors.text} />
                    <Text style={[styles.deviceText, { color: colors.text }]}>Offline-First Vault &amp; Multi-Store Sync</Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={[styles.loginBtn, { backgroundColor: '#FF4D00' }]}
                  onPress={() => void openAuthMode('qr')}
                  activeOpacity={0.85}
                >
                  <QrCode size={16} color="#ffffff" />
                  <Text style={styles.loginBtnText}>Pair via Admin QR Code</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.secondaryBtn, { borderColor: colors.border, backgroundColor: colors.subtle }]}
                  onPress={() => void openAuthMode('credentials')}
                  activeOpacity={0.85}
                >
                  <KeyRound size={15} color={colors.text} />
                  <Text style={[styles.secondaryBtnText, { color: colors.text }]}>Login with URL &amp; Password</Text>
                  <ArrowRight size={14} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <TouchableOpacity
                  onPress={() => {
                    setShowLoginForm(false);
                    setErrorMessage(null);
                  }}
                  style={styles.backLink}
                  activeOpacity={0.7}
                >
                  <ArrowLeft size={15} color={colors.textSecondary} />
                  <Text style={[styles.backLinkText, { color: colors.textSecondary }]}>Back</Text>
                </TouchableOpacity>

                {/* Segmented Switcher: URL & Login vs Scan Admin QR */}
                <View style={[styles.segment, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <TouchableOpacity
                    onPress={() => void openAuthMode('credentials')}
                    style={[
                      styles.segBtn,
                      authTab === 'credentials' && { backgroundColor: '#0A0A0A' },
                    ]}
                    activeOpacity={0.8}
                  >
                    <KeyRound size={14} color={authTab === 'credentials' ? '#ffffff' : colors.textSecondary} />
                    <Text style={[styles.segText, { color: authTab === 'credentials' ? '#ffffff' : colors.textSecondary }]}>
                      URL &amp; Login
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => void openAuthMode('qr')}
                    style={[
                      styles.segBtn,
                      authTab === 'qr' && { backgroundColor: '#FF4D00' },
                    ]}
                    activeOpacity={0.8}
                  >
                    <QrCode size={14} color={authTab === 'qr' ? '#ffffff' : colors.textSecondary} />
                    <Text style={[styles.segText, { color: authTab === 'qr' ? '#ffffff' : colors.textSecondary }]}>
                      Scan Admin QR
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Error Alert */}
                {errorMessage && (
                  <View style={[styles.errorBox, { backgroundColor: colors.isDark ? '#450a0a' : '#fee2e2' }]}>
                    <AlertCircle size={15} color="#dc2626" />
                    <Text style={styles.errorText}>{errorMessage}</Text>
                  </View>
                )}

                {authTab === 'credentials' ? (
                  <View style={[styles.formCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                    <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>STORE URL</Text>
                    <View style={[styles.inputWrapper, { backgroundColor: colors.subtle, borderColor: colors.border }]}>
                      <Store size={15} color={colors.textSecondary} style={styles.inputIcon} />
                      <TextInput
                        style={[styles.input, { color: colors.text }]}
                        placeholder="e.g. mystore.com"
                        placeholderTextColor={colors.textMuted}
                        value={storeUrl}
                        onChangeText={setStoreUrl}
                        autoCapitalize="none"
                        autoCorrect={false}
                        keyboardType="url"
                        editable={!isSubmitting}
                      />
                    </View>

                    <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>EMAIL ADDRESS</Text>
                    <View style={[styles.inputWrapper, { backgroundColor: colors.subtle, borderColor: colors.border }]}>
                      <Mail size={15} color={colors.textSecondary} style={styles.inputIcon} />
                      <TextInput
                        style={[styles.input, { color: colors.text }]}
                        placeholder="admin@example.com"
                        placeholderTextColor={colors.textMuted}
                        value={email}
                        onChangeText={setEmail}
                        autoCapitalize="none"
                        autoCorrect={false}
                        keyboardType="email-address"
                        editable={!isSubmitting}
                      />
                    </View>

                    <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>PASSWORD</Text>
                    <View style={[styles.inputWrapper, { backgroundColor: colors.subtle, borderColor: colors.border }]}>
                      <Lock size={15} color={colors.textSecondary} style={styles.inputIcon} />
                      <TextInput
                        style={[styles.input, { color: colors.text, paddingRight: 32 }]}
                        placeholder="••••••••••••"
                        placeholderTextColor={colors.textMuted}
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry={!showPassword}
                        autoCapitalize="none"
                        editable={!isSubmitting}
                      />
                      <TouchableOpacity
                        onPress={() => setShowPassword((prev) => !prev)}
                        style={styles.eyeBtn}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? (
                          <EyeOff size={16} color={colors.textSecondary} />
                        ) : (
                          <Eye size={16} color={colors.textSecondary} />
                        )}
                      </TouchableOpacity>
                    </View>

                    <View style={[styles.deviceBadge, { backgroundColor: colors.subtle }]}>
                      <ShieldCheck size={13} color="#FF4D00" />
                      <Text style={[styles.deviceText, { color: colors.textSecondary }]}>
                        Secure Terminal: {deviceName}
                      </Text>
                    </View>

                    <TouchableOpacity
                      style={[styles.loginBtn, isSubmitting && { opacity: 0.7 }]}
                      onPress={handleLogin}
                      disabled={isSubmitting}
                      activeOpacity={0.8}
                    >
                      {isSubmitting ? (
                        <ActivityIndicator color="#ffffff" size="small" />
                      ) : (
                        <>
                          <Text style={styles.loginBtnText}>Connect Store</Text>
                          <ArrowRight size={14} color="#ffffff" />
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={[styles.formCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                    {!cameraPermission?.granted ? (
                      <View style={styles.qrPermBox}>
                        <QrCode size={36} color="#FF4D00" />
                        <Text style={[styles.qrCaption, { color: colors.textSecondary }]}>
                          Camera permission is required to scan the Pair QR code from your Admin Panel.
                        </Text>
                        <TouchableOpacity
                          style={[styles.loginBtn, { backgroundColor: '#FF4D00', width: '100%' }]}
                          onPress={() => void requestCameraPermission()}
                          activeOpacity={0.85}
                        >
                          <Text style={styles.loginBtnText}>Grant Camera Permission</Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <View style={styles.cameraWrap}>
                        <CameraView
                          style={styles.camera}
                          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                          onBarcodeScanned={isSubmitting ? undefined : handleQrScanned}
                        />
                        {isSubmitting ? (
                          <View style={styles.cameraOverlay}>
                            <ActivityIndicator size="large" color="#ffffff" />
                            <Text style={styles.cameraHint}>Pairing store securely...</Text>
                          </View>
                        ) : (
                          <Text style={[styles.qrCaption, { color: colors.textSecondary }]}>
                            Open Admin Panel → Top Bar "Pair QR" → Point camera at the QR code (valid 5 min)
                          </Text>
                        )}
                      </View>
                    )}
                  </View>
                )}
              </>
            )}
          </ScrollView>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  keyboardContainer: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 60,
  },
  header: {
    alignItems: 'center',
    marginBottom: 20,
    gap: 8,
  },
  orbitBadge: {
    width: 78,
    height: 78,
    borderRadius: 22,
    backgroundColor: '#0A0A0A',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 6,
  },
  brandSubtitle: {
    fontSize: 12,
    marginTop: 2,
    textAlign: 'center',
  },
  backLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 8,
    alignSelf: 'flex-start',
  },
  backLinkText: {
    fontSize: 13,
    fontWeight: '600',
  },
  segment: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    gap: 6,
    marginBottom: 10,
  },
  segBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 8,
  },
  segText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 8,
    borderRadius: 8,
    marginBottom: 10,
  },
  errorText: {
    fontSize: 11.5,
    color: '#dc2626',
    flex: 1,
  },
  formCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 7,
  },
  inputLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
    marginTop: 2,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
  },
  inputIcon: {
    marginRight: 6,
  },
  input: {
    flex: 1,
    height: 38,
    fontSize: 12.5,
    padding: 0,
  },
  eyeBtn: {
    padding: 6,
    marginRight: -2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  deviceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 8,
    borderRadius: 8,
    marginTop: 2,
  },
  deviceText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  loginBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#0A0A0A',
    paddingVertical: 12,
    borderRadius: 10,
    marginTop: 4,
  },
  loginBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#ffffff',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderWidth: 1,
    paddingVertical: 11,
    borderRadius: 10,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  qrPermBox: {
    alignItems: 'center',
    paddingVertical: 20,
    gap: 12,
  },
  cameraWrap: {
    gap: 10,
    alignItems: 'center',
  },
  camera: {
    width: '100%',
    height: 270,
    borderRadius: 12,
    overflow: 'hidden',
  },
  cameraOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 12,
    gap: 8,
  },
  cameraHint: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  qrCaption: {
    fontSize: 11.5,
    textAlign: 'center',
    lineHeight: 16,
  },
});
