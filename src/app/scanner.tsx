import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { Camera, X } from 'lucide-react-native';
import React, { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { submitWmsScanAction } from '@/api/client';
import { getDatabase } from '@/db/client';
import { findProductByBarcodeOrSku } from '@/db/repositories/productsRepo';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';

type ScanMode = 'lookup' | 'po_receive' | 'cycle_count' | 'pack_verify' | 'return_intake';

export default function BarcodeScannerScreen() {
  const palette = useThemePalette();
  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const profiles = useSessionStore((s) => s.profiles);
  const activeProfile = profiles.find((p) => p.tenantId === activeTenantId) ?? null;

  const [permission, requestPermission] = useCameraPermissions();
  const [mode, setMode] = useState<ScanMode>('lookup');
  const [returnCond, setReturnCond] = useState<'resellable' | 'damaged'>('resellable');
  const [damagedPhotoB64, setDamagedPhotoB64] = useState<string | undefined>(undefined);
  const [notFoundCode, setNotFoundCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const scanLockRef = useRef(false);

  const captureDamageProof = async () => {
    const res = await ImagePicker.launchCameraAsync({ base64: true, quality: 0.5 });
    if (!res.canceled && res.assets?.[0]?.base64) {
      setDamagedPhotoB64(`data:image/jpeg;base64,${res.assets[0].base64}`);
    }
  };

  const handleScanned = async ({ data }: { data: string }) => {
    if (scanLockRef.current || !activeTenantId || busy) return;
    scanLockRef.current = true;

    if (mode === 'lookup') {
      const db = await getDatabase();
      const match = await findProductByBarcodeOrSku(db, activeTenantId, data);
      if (match) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        router.replace({ pathname: '/products/[id]', params: { id: String(match.id) } });
        return;
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      setNotFoundCode(data);
      return;
    }

    if (!activeProfile) return;
    setBusy(true);
    try {
      await submitWmsScanAction(activeProfile, {
        mode,
        code: data,
        qty: 1,
        condition: mode === 'return_intake' ? returnCond : undefined,
        photo_b64: mode === 'return_intake' && returnCond === 'damaged' ? damagedPhotoB64 : undefined,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert('WMS Scan Recorded', `${mode.replace('_', ' ').toUpperCase()} completed for ${data}`, [
        { text: 'Scan Next', onPress: () => { scanLockRef.current = false; } },
      ]);
    } catch (err: any) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert('Scan Error', err?.response?.data?.error || err?.message || 'Failed to process scan', [
        { text: 'Retry', onPress: () => { scanLockRef.current = false; } },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const MODES: { key: ScanMode; label: string }[] = [
    { key: 'lookup', label: 'Lookup' },
    { key: 'po_receive', label: 'PO Receive' },
    { key: 'cycle_count', label: 'Cycle Count' },
    { key: 'pack_verify', label: 'Pack Verify' },
    { key: 'return_intake', label: 'Return Intake' },
  ];

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <Text style={styles.title}>WMS Barcode Scanner</Text>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <X size={24} color="#FFFFFF" />
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.modeStrip} contentContainerStyle={styles.modeStripContent}>
        {MODES.map((m) => (
          <Pressable
            key={m.key}
            onPress={() => { setMode(m.key); scanLockRef.current = false; setNotFoundCode(null); }}
            style={[styles.modePill, mode === m.key ? { backgroundColor: palette.accent } : { backgroundColor: '#1F2937' }]}
          >
            <Text style={styles.modeText}>{m.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {mode === 'return_intake' && (
        <View style={styles.returnBar}>
          <Pressable onPress={() => setReturnCond('resellable')} style={[styles.condBtn, returnCond === 'resellable' && { backgroundColor: '#059669' }]}>
            <Text style={styles.modeText}>Resellable (+1)</Text>
          </Pressable>
          <Pressable onPress={() => setReturnCond('damaged')} style={[styles.condBtn, returnCond === 'damaged' && { backgroundColor: '#DC2626' }]}>
            <Text style={styles.modeText}>Damaged</Text>
          </Pressable>
          {returnCond === 'damaged' && (
            <Pressable onPress={() => void captureDamageProof()} style={styles.photoBtn}>
              <Camera size={14} color="#FFFFFF" />
              <Text style={styles.modeText}>{damagedPhotoB64 ? 'Photo Ready' : 'Proof Photo'}</Text>
            </Pressable>
          )}
        </View>
      )}

      {!permission?.granted ? (
        <View style={styles.center}>
          <Text style={styles.permText}>Camera permission is required to scan barcodes.</Text>
          <Pressable onPress={() => void requestPermission()} style={[styles.btn, { backgroundColor: palette.accent }]}>
            <Text style={styles.btnText}>Enable Camera</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.cameraWrap}>
          <CameraView
            style={StyleSheet.absoluteFill}
            barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'code128', 'code39', 'qr'] }}
            onBarcodeScanned={(res) => void handleScanned(res)}
          />
          <View style={styles.reticleWrap}>
            <View style={[styles.reticle, { borderColor: palette.accent }]} />
            <Text style={styles.hint}>
              {mode === 'pack_verify' || mode === 'return_intake' ? 'Scan Order Barcode / Invoice #' : 'Align Product SKU / Barcode'}
            </Text>
          </View>
          {notFoundCode ? (
            <View style={styles.notFound}>
              <Text style={styles.notFoundText}>No local product matched: {notFoundCode}</Text>
              <Pressable onPress={() => { setNotFoundCode(null); scanLockRef.current = false; }} style={[styles.retryBtn, { backgroundColor: palette.accent }]}>
                <Text style={styles.retryText}>Scan Again</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#000000' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  title: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  modeStrip: { maxHeight: 46 },
  modeStripContent: { paddingHorizontal: 14, gap: 8, alignItems: 'center' },
  modePill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  modeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  returnBar: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingBottom: 8 },
  condBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#374151' },
  photoBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#2563EB' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  permText: { color: '#D1D5DB', fontSize: 14, textAlign: 'center' },
  btn: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12 },
  btnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  cameraWrap: { flex: 1, position: 'relative' },
  reticleWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  reticle: { width: 250, height: 150, borderWidth: 2, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.12)' },
  hint: { color: '#FFFFFF', fontSize: 13, fontWeight: '600', backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  notFound: { position: 'absolute', left: 16, right: 16, bottom: 24, backgroundColor: 'rgba(17,24,39,0.95)', borderRadius: 14, padding: 14, gap: 10 },
  notFoundText: { color: '#F9FAFB', fontSize: 13, fontWeight: '600' },
  retryBtn: { alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  retryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
});
